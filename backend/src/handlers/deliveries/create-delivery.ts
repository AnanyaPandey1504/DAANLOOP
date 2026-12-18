import { randomUUID } from 'node:crypto';
import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { z } from 'zod';
import { buildAuditLogItem } from '../../shared/audit';
import { requireRole } from '../../shared/auth';
import { requireEnv } from '../../shared/env';
import { ConflictError, NotFoundError, ValidationError } from '../../shared/errors';
import { optionalIdempotencyKey } from '../../shared/idempotency';
import { errorResponse, successResponse } from '../../shared/response';
import { commitMutation, readOperation, type OperationKey } from '../../shared/transactions';
import { parseJsonBody } from '../../shared/validation';
import { CognitoDirectory } from '../../modules/admin/directory/cognito-directory';
import { createDeliveryBodySchema } from '../../modules/deliveries/deliveries.schema';
import type { DeliveryRecord } from '../../modules/deliveries/deliveries.types';
import { deliveryView } from '../../modules/deliveries/delivery-view';
import { NgoRequestsRepository } from '../../modules/ngo-requests/ngo-requests.repository';

const ngoRequestsRepository = new NgoRequestsRepository();

/** POST /v1/admin/deliveries — atomically creates (and optionally assigns) a delivery with audit logging. */
export async function handler(
  event: APIGatewayProxyEvent
): Promise<APIGatewayProxyResult> {
  try {
    const auth = requireRole(event, ['ADMIN']);
    const input = parseJsonBody(
      event,
      createDeliveryBodySchema.extend({ volunteerId: z.string().trim().min(1).optional() })
    );
    const key = optionalIdempotencyKey(event);
    const operation: OperationKey | undefined = key
      ? { actorId: auth.userId, operation: 'DELIVERY_CREATE#' + input.requestId, key, input }
      : undefined;

    if (operation) {
      const existing = await readOperation<DeliveryRecord>(operation);
      if (existing) return successResponse(deliveryView(existing), 201);
    }

    if (input.volunteerId && !(await new CognitoDirectory().find('VOLUNTEER', input.volunteerId))?.active) {
      throw new ValidationError('Choose an active volunteer.');
    }

    const request = await ngoRequestsRepository.getRequestById(input.requestId);
    if (!request) {
      throw new NotFoundError('NGO request not found');
    }
    if (request.status !== 'APPROVED' && request.status !== 'PARTIALLY_APPROVED') {
      throw new ConflictError('Deliveries can only be created for APPROVED or PARTIALLY_APPROVED requests');
    }
    if (!request.approvedItems?.length || !request.reservedAllocations?.length) {
      throw new ValidationError('Approved request is missing approvedItems or reservedAllocations');
    }

    const now = new Date().toISOString();
    const record: DeliveryRecord = {
      deliveryId: `DEL-${randomUUID()}`,
      requestId: request.requestId,
      ngoId: request.ngoId,
      status: input.volunteerId ? 'ASSIGNED' : 'PENDING_ASSIGNMENT',
      ...(input.volunteerId ? { assignedVolunteerId: input.volunteerId, assignedAt: now } : {}),
      approvedItems: request.approvedItems,
      reservedAllocations: request.reservedAllocations,
      createdAt: now,
      updatedAt: now,
    };

    const auditLog = buildAuditLogItem({
      entityType: 'DELIVERY',
      entityId: record.deliveryId,
      action: input.volunteerId ? 'DELIVERY_ASSIGNED' : 'DELIVERY_CREATED',
      actorId: auth.userId,
      actorRole: 'ADMIN',
      metadata: {
        requestId: record.requestId,
        ngoId: record.ngoId,
        ...(input.volunteerId ? { volunteerId: input.volunteerId } : {}),
      },
    });

    const created = await commitMutation(
      [
        {
          Put: {
            TableName: requireEnv('DELIVERIES_TABLE'),
            Item: record,
            ConditionExpression: 'attribute_not_exists(deliveryId)',
          },
        },
        {
          Update: {
            TableName: requireEnv('NGO_REQUESTS_TABLE'),
            Key: { requestId: record.requestId },
            UpdateExpression: 'SET deliveryId = :deliveryId',
            ConditionExpression:
              'attribute_exists(requestId) AND attribute_not_exists(deliveryId) AND (#status = :approved OR #status = :partiallyApproved)',
            ExpressionAttributeNames: { '#status': 'status' },
            ExpressionAttributeValues: {
              ':deliveryId': record.deliveryId,
              ':approved': 'APPROVED',
              ':partiallyApproved': 'PARTIALLY_APPROVED',
            },
          },
        },
      ],
      auditLog,
      record,
      operation
    );

    return successResponse(deliveryView(created), 201);
  } catch (err) {
    return errorResponse(err);
  }
}
