import { buildAuditLogItem } from '../../shared/audit';
import { commitMutation, readOperation, type OperationKey } from '../../shared/transactions';
import { requireEnv } from '../../shared/env';
import { ConflictError, NotFoundError, ValidationError } from '../../shared/errors';
import { NgoRequestsRepository } from '../ngo-requests/ngo-requests.repository';
import { RealInventoryReadService } from '../inventory/dynamodb-inventory-read.service';
import { movement, stockWrites } from '../inventory/stock-mutations';
import { validateAdminApproval } from './admin-requests.validation';
import { approveNgoRequestBodySchema } from './admin-requests.schema';
import type { NgoRequestRecord } from '../ngo-requests/ngo-requests.types';
import { z } from 'zod';

export const approvalRequestSchema = z.union([approveNgoRequestBodySchema, z.object({ quantities: z.array(z.number().int().nonnegative()) })]);

export async function approveAtomically(actorId: string, requestId: string, key: string, input: z.infer<typeof approvalRequestSchema>): Promise<NgoRequestRecord> {
  const operation: OperationKey = { actorId, operation: 'NGO_APPROVE#' + requestId, key, input };
  const previous = await readOperation<NgoRequestRecord>(operation);
  if (previous) return previous;
  const request = await new NgoRequestsRepository().getRequestById(requestId);
  if (!request) throw new NotFoundError('NGO request not found.');
  if (request.status !== 'PENDING') throw new ConflictError('Only PENDING requests can be approved.');
  let body;
  if ('quantities' in input) {
    if (input.quantities.length !== request.requestedItems.length) throw new ValidationError('Enter one quantity per category.');
    const approvedItems = request.requestedItems.map((row, index) => ({ category: row.category, quantity: input.quantities[index] })).filter((row) => row.quantity > 0);
    if (!approvedItems.length) throw new ValidationError('Approve at least one item.');
    body = { approvedItems, allocations: await new RealInventoryReadService().allocate(approvedItems) };
  } else body = input;
  const plan = validateAdminApproval(request.requestedItems, body);
  const now = new Date().toISOString();
  const updated: NgoRequestRecord = { ...request, status: plan.approvalType, approvedItems: plan.approvedItems, reservedAllocations: plan.allocations, approvedBy: actorId, approvedAt: now };
  const audit = buildAuditLogItem({
    entityType: 'NGO_REQUEST', entityId: requestId, actorId, actorRole: 'ADMIN',
    action: plan.approvalType === 'APPROVED' ? 'NGO_REQUEST_APPROVED' : 'NGO_REQUEST_PARTIALLY_APPROVED',
    metadata: { approvedItems: plan.approvedItems, reservedAllocations: plan.allocations },
  });
  return commitMutation([
    ...stockWrites(movement(plan.allocations, 'AVAILABLE', 'RESERVED'), now),
    { Put: { TableName: requireEnv('NGO_REQUESTS_TABLE'), Item: updated, ConditionExpression: '#status = :pending', ExpressionAttributeNames: { '#status': 'status' }, ExpressionAttributeValues: { ':pending': 'PENDING' } } },
  ], audit, updated, operation);
}
