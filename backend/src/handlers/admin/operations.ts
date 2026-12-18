import { randomBytes } from 'node:crypto';
import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { z } from 'zod';
import { requireRole } from '../../shared/auth';
import { successResponse, errorResponse } from '../../shared/response';
import { parseJsonBody, validateWithSchema } from '../../shared/validation';
import { optionalIdempotencyKey } from '../../shared/idempotency';
import { scanRows } from '../../shared/read-all';
import { requireEnv } from '../../shared/env';
import { buildAuditLogItem, type AuditLogEntry } from '../../shared/audit';
import { commitMutation } from '../../shared/transactions';
import { DonationRepository, locationsTable } from '../../modules/donations/donation.repository';
import { NgoRequestsRepository } from '../../modules/ngo-requests/ngo-requests.repository';
import type { NgoRequestRecord } from '../../modules/ngo-requests/ngo-requests.types';
import { canonicalCategory, stockWrites } from '../../modules/inventory/stock-mutations';
import { inventoryView } from '../../modules/inventory/inventory-view';
import { DynamoDBInventoryRepository } from '../../repositories/dynamodbInventoryRepository';
import type { DonationRecord } from '../../modules/donations/donation.repository';
import type { DeliveryRecord } from '../../modules/deliveries/deliveries.types';
import { NotFoundError, ValidationError } from '../../shared/errors';

const id = z.string().trim().min(1).max(100);
const auditQuerySchema = z.object({
  entityType: z.string().trim().min(1).max(64).optional(),
  entityId: z.string().trim().min(1).max(128).optional(),
  performedBy: z.string().trim().min(1).max(128).optional(),
});

export async function requests(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  try {
    requireRole(event, ['ADMIN']);
    if (event.pathParameters?.id !== undefined) {
      const requestId = validateWithSchema(id, event.pathParameters.id, 'Invalid request ID');
      const row = await new NgoRequestsRepository().getRequestById(requestId);
      if (!row) throw new NotFoundError('Request not found.');
      return successResponse(row);
    }
    const rows = await scanRows<NgoRequestRecord>(requireEnv('NGO_REQUESTS_TABLE'));
    return successResponse(rows.sort((a, b) => a.requestedAt.localeCompare(b.requestedAt)));
  } catch (error) { return errorResponse(error); }
}

export async function audits(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  try {
    requireRole(event, ['ADMIN']);
    const query = validateWithSchema(auditQuerySchema, event.queryStringParameters ?? {}, 'Invalid audit query parameters');
    const rows = await scanRows<AuditLogEntry & { performedBy?: string }>(requireEnv('AUDIT_LOGS_TABLE'));
    const filtered = rows.filter((entry) => {
      if (query.entityType && entry.entityType !== query.entityType) return false;
      if (query.entityId && entry.entityId !== query.entityId) return false;
      if (query.performedBy && (entry.performedBy ?? entry.actorId) !== query.performedBy) return false;
      return true;
    });
    return successResponse(filtered.sort((a, b) => b.timestamp.localeCompare(a.timestamp)));
  } catch (error) { return errorResponse(error); }
}

export async function updateLocation(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  try {
    const auth = requireRole(event, ['ADMIN']);
    const locationId = validateWithSchema(id, event.pathParameters?.id, 'Invalid location ID');
    const input = parseJsonBody(event, z.object({ active: z.boolean().optional(), storageNote: z.string().trim().max(200).optional() }).refine((row) => row.active !== undefined || row.storageNote !== undefined));
    const location = await new DonationRepository().getLocation(locationId);
    if (!location) throw new NotFoundError('Location not found.');
    const now = new Date().toISOString();
    const updated = { ...location, ...input, updatedAt: now };
    const fields = [...Object.entries(input).filter(([, value]) => value !== undefined), ['updatedAt', now] as const];
    return successResponse(await commitMutation([{ Update: {
      TableName: locationsTable(), Key: { locationId },
      UpdateExpression: 'SET ' + fields.map((_, index) => '#f' + index + ' = :v' + index).join(', '),
      ConditionExpression: 'attribute_exists(locationId)',
      ExpressionAttributeNames: Object.fromEntries(fields.map(([key], index) => ['#f' + index, key])),
      ExpressionAttributeValues: Object.fromEntries(fields.map(([, value], index) => [':v' + index, value])),
    } }], buildAuditLogItem({ entityType: 'LOCATION', entityId: locationId, action: input.active === undefined ? 'LOCATION_STORAGE_UPDATED' : input.active ? 'LOCATION_ENABLED' : 'LOCATION_PAUSED', actorRole: 'ADMIN', actorId: auth.userId }), updated));
  } catch (error) { return errorResponse(error); }
}

export async function adjustInventory(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  try {
    const auth = requireRole(event, ['ADMIN']);
    const category = canonicalCategory(validateWithSchema(id, event.pathParameters?.category ?? event.pathParameters?.id, 'Invalid clothing category'));
    const body = parseJsonBody(event, z.object({ locationId: id, delta: z.number().int().min(-5000).max(5000), reason: z.string().trim().min(1).max(500) }));
    if (body.delta === 0) throw new ValidationError('Quantity change must be non-zero.');
    const { locationId, delta, reason } = body;
    if (!await new DonationRepository().getLocation(locationId)) throw new NotFoundError('Location not found.');
    const key = optionalIdempotencyKey(event);
    const audit = buildAuditLogItem({ entityType: 'INVENTORY', entityId: locationId + ':' + category, action: 'STOCK_ADJUSTED', actorRole: 'ADMIN', actorId: auth.userId, metadata: { reason, delta } });
    return successResponse(await commitMutation(
      stockWrites([{ locationId, category, quantity: Math.abs(delta), status: 'AVAILABLE', delta }], audit.timestamp),
      audit,
      { locationId, category, delta },
      key ? { actorId: auth.userId, operation: 'INVENTORY_ADJUST#' + locationId + ':' + category, key, input: body } : undefined,
    ));
  } catch (error) { return errorResponse(error); }
}

export async function analytics(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  try {
    requireRole(event, ['ADMIN']);
    const [donations, deliveries, records, locations] = await Promise.all([
      scanRows<DonationRecord>(requireEnv('DONATIONS_TABLE')), scanRows<DeliveryRecord>(requireEnv('DELIVERIES_TABLE')),
      new DynamoDBInventoryRepository().getInventory(), new DonationRepository().listLocations(),
    ]);
    const { inventory } = inventoryView(records, locations.map((row) => row.locationId));
    return successResponse({
      inspectedDonations: donations.filter((row) => ['VERIFIED', 'PARTIALLY_VERIFIED', 'REJECTED', 'COMPLETED'].includes(row.status)).length,
      completedDeliveries: deliveries.filter((row) => ['DELIVERED', 'DISCREPANCY'].includes(row.status)).length,
      inventory,
    });
  } catch (error) { return errorResponse(error); }
}

export async function rotateLocationQr(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  try {
    const auth = requireRole(event, ['ADMIN']);
    const locationId = validateWithSchema(id, event.pathParameters?.id, 'Invalid location ID');
    const location = await new DonationRepository().getLocation(locationId);
    if (!location) throw new NotFoundError('Location not found.');
    const qrReference = 'qr_' + randomBytes(18).toString('base64url');
    const now = new Date().toISOString();
    const updated = { ...location, qrReference, updatedAt: now };
    return successResponse(await commitMutation([{ Update: {
      TableName: locationsTable(), Key: { locationId }, UpdateExpression: 'SET qrReference = :next, updatedAt = :now',
      ConditionExpression: 'qrReference = :previous', ExpressionAttributeValues: { ':next': qrReference, ':previous': location.qrReference, ':now': now },
    } }], buildAuditLogItem({ entityType: 'LOCATION', entityId: locationId, action: 'LOCATION_QR_ROTATED', actorRole: 'ADMIN', actorId: auth.userId }), updated));
  } catch (error) { return errorResponse(error); }
}
