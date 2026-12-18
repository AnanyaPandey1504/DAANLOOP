import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { requireRole } from '../../shared/auth';
import { successResponse, errorResponse } from '../../shared/response';
import { validateWithSchema } from '../../shared/validation';
import { NgoRequestsRepository } from '../../modules/ngo-requests/ngo-requests.repository';
import { ngoRequestIdParamSchema } from '../../modules/ngo-requests/ngo-requests.schema';
import { ConflictError, NotFoundError } from '../../shared/errors';
import { requireEnv } from '../../shared/env';
import { buildAuditLogItem } from '../../shared/audit';
import { commitMutation } from '../../shared/transactions';
import { movement, stockWrites } from '../../modules/inventory/stock-mutations';

export async function handler(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  try {
    const auth = requireRole(event, ['NGO']);
    const { id } = validateWithSchema(ngoRequestIdParamSchema, event.pathParameters ?? {}, 'Invalid path parameters');
    const request = await new NgoRequestsRepository().getRequestById(id);
    if (!request || request.ngoId !== auth.userId) throw new NotFoundError('NGO request not found.');
    if (!['PENDING', 'APPROVED', 'PARTIALLY_APPROVED'].includes(request.status) || request.deliveryId) throw new ConflictError('Only requests before delivery assignment can be cancelled.');
    const now = new Date().toISOString();
    const updated = { ...request, status: 'CANCELLED', cancelledAt: now };
    const audit = buildAuditLogItem({ entityType: 'NGO_REQUEST', entityId: id, action: 'NGO_REQUEST_CANCELLED', actorId: auth.userId, actorRole: 'NGO' });
    return successResponse(await commitMutation([
      ...stockWrites(movement(request.reservedAllocations ?? [], 'RESERVED', 'AVAILABLE'), now),
      { Put: { TableName: requireEnv('NGO_REQUESTS_TABLE'), Item: updated,
        ConditionExpression: '#s = :prior AND ngoId = :ngo AND attribute_not_exists(deliveryId)',
        ExpressionAttributeNames: { '#s': 'status' }, ExpressionAttributeValues: { ':prior': request.status, ':ngo': auth.userId },
      } },
    ], audit, updated));
  } catch (error) {
    return errorResponse(error);
  }
}
