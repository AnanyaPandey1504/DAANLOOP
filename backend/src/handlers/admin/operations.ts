import { randomBytes } from 'node:crypto';
import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { z } from 'zod';
import { requireRole } from '../../shared/auth';
import { successResponse, errorResponse } from '../../shared/response';
import { parseJsonBody, validateWithSchema } from '../../shared/validation';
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
import { NotFoundError } from '../../shared/errors';

const id = z.string().min(1).max(100);
export async function requests(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  try {
    requireRole(event, ['ADMIN']);
    if (event.pathParameters?.id) {
      const row = await new NgoRequestsRepository().getRequestById(event.pathParameters.id);
      if (!row) throw new NotFoundError('Request not found.');
      return successResponse(row);
    }
    return successResponse(await scanRows<NgoRequestRecord>(requireEnv('NGO_REQUESTS_TABLE')));
  } catch (error) { return errorResponse(error); }
}

export async function audits(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  try {
    requireRole(event, ['ADMIN']);
    return successResponse((await scanRows<AuditLogEntry>(requireEnv('AUDIT_LOGS_TABLE'))).sort((a,b) => b.timestamp.localeCompare(a.timestamp)));
  } catch (error) { return errorResponse(error); }
}

export async function updateLocation(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  try {
    const auth = requireRole(event, ['ADMIN']);
    const locationId = validateWithSchema(id, event.pathParameters?.id, 'Invalid location ID');
    const input = parseJsonBody(event, z.object({ active: z.boolean().optional(), storageNote: z.string().trim().max(200).optional() }).refine((row) => row.active !== undefined || row.storageNote !== undefined));
    const location = await new DonationRepository().getLocation(locationId);
    if (!location) throw new NotFoundError('Location not found.');
    const updated = { ...location, ...input };
    const fields = Object.entries(input).filter(([, value]) => value !== undefined);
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
    const { locationId, delta, reason } = parseJsonBody(event, z.object({ locationId: id, delta: z.number().int().min(-5000).max(5000), reason: z.string().trim().min(1).max(500) }));
    if (!await new DonationRepository().getLocation(locationId)) throw new NotFoundError('Location not found.');
    const audit = buildAuditLogItem({ entityType: 'INVENTORY', entityId: locationId + ':' + category, action: 'STOCK_ADJUSTED', actorRole: 'ADMIN', actorId: auth.userId, metadata: { reason, delta } });
    return successResponse(await commitMutation(stockWrites([{ locationId, category, quantity: Math.abs(delta), status: 'AVAILABLE', delta }], audit.timestamp), audit, { locationId, category, delta }));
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
    const updated = { ...location, qrReference };
    return successResponse(await commitMutation([{ Update: {
      TableName: locationsTable(), Key: { locationId }, UpdateExpression: 'SET qrReference = :next',
      ConditionExpression: 'qrReference = :previous', ExpressionAttributeValues: { ':next': qrReference, ':previous': location.qrReference },
    } }], buildAuditLogItem({ entityType: 'LOCATION', entityId: locationId, action: 'LOCATION_QR_ROTATED', actorRole: 'ADMIN', actorId: auth.userId }), updated));
  } catch (error) { return errorResponse(error); }
}
