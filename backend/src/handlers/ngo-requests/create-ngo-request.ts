import { randomUUID } from 'node:crypto';
import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { buildAuditLogItem } from '../../shared/audit';
import { requireRole } from '../../shared/auth';
import { requireEnv } from '../../shared/env';
import { ConflictError, ValidationError } from '../../shared/errors';
import { optionalIdempotencyKey } from '../../shared/idempotency';
import { errorResponse, successResponse } from '../../shared/response';
import { commitMutation, readOperation, type OperationKey } from '../../shared/transactions';
import { parseJsonBody } from '../../shared/validation';
import { RealInventoryReadService } from '../../modules/inventory/dynamodb-inventory-read.service';
import { createNgoRequestSchema } from '../../modules/ngo-requests/ngo-requests.schema';
import type { NgoRequestRecord } from '../../modules/ngo-requests/ngo-requests.types';

const inventoryReadService = new RealInventoryReadService();

/**
 * POST /v1/ngos/requests
 * Creates a new NGO stock request in PENDING status atomically with its audit entry
 * and optional Idempotency-Key protection.
 */
export async function handler(
  event: APIGatewayProxyEvent
): Promise<APIGatewayProxyResult> {
  try {
    const auth = requireRole(event, ['NGO']);
    const input = parseJsonBody(event, createNgoRequestSchema);
    const key = optionalIdempotencyKey(event);
    const operation: OperationKey | undefined = key
      ? { actorId: auth.userId, operation: 'NGO_REQUEST_CREATE', key, input }
      : undefined;

    if (operation) {
      const existing = await readOperation<NgoRequestRecord>(operation);
      if (existing) {
        return successResponse(existing, 201);
      }
    }

    for (const item of input.requestedItems) {
      const available = await inventoryReadService.getAvailableStock(item.category);
      if (available === null) {
        throw new ValidationError(`Unknown clothing category: ${item.category}`);
      }
      if (item.quantity > available) {
        throw new ConflictError(
          `Insufficient available stock for category ${item.category}`,
          { category: item.category, requested: item.quantity, available }
        );
      }
    }

    const now = new Date().toISOString();
    const record: NgoRequestRecord = {
      requestId: `REQ-${randomUUID()}`,
      ngoId: auth.userId,
      requestedItems: input.requestedItems,
      urgent: input.urgent ?? false,
      ...(input.notes !== undefined ? { notes: input.notes } : {}),
      status: 'PENDING',
      requestedAt: now,
    };

    const auditLog = buildAuditLogItem({
      entityType: 'NGO_REQUEST',
      entityId: record.requestId,
      action: 'NGO_REQUEST_CREATED',
      actorId: auth.userId,
      actorRole: 'NGO',
      metadata: {
        urgent: record.urgent,
        itemCount: record.requestedItems.length,
      },
    });

    const created = await commitMutation(
      [
        {
          Put: {
            TableName: requireEnv('NGO_REQUESTS_TABLE'),
            Item: record,
            ConditionExpression: 'attribute_not_exists(requestId)',
          },
        },
      ],
      auditLog,
      record,
      operation
    );

    return successResponse(created, 201);
  } catch (err) {
    return errorResponse(err);
  }
}
