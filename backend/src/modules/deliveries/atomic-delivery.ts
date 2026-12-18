import { z } from 'zod';
import { buildAuditLogItem } from '../../shared/audit';
import { commitMutation, readOperation, type TransactionItem, type OperationKey } from '../../shared/transactions';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../../shared/errors';
import { requireEnv } from '../../shared/env';
import { canonicalCategory, movement, stockWrites } from '../inventory/stock-mutations';
import { DeliveriesRepository } from './deliveries.repository';
import { reportDiscrepancyBodySchema, type ReportDiscrepancyBody } from './deliveries.schema';
import { validateDiscrepancy } from './discrepancy';
import type { DeliveryRecord, DeliveryStatus } from './deliveries.types';

export const receiptSchema = z.object({ quantities: z.array(z.number().int().nonnegative()).optional(), discrepancy: z.string().trim().max(500).optional() });
type Action = 'pickup' | 'dispatch' | 'confirm' | 'discrepancy';
const repository = new DeliveriesRepository();

export async function transitionDelivery(
  action: Action, actorId: string, deliveryId: string,
  input: z.infer<typeof receiptSchema> | ReportDiscrepancyBody = {},
  key?: string,
): Promise<DeliveryRecord> {
  const operation: OperationKey | undefined = key ? { actorId, operation: 'DELIVERY_' + action + '#' + deliveryId, key, input } : undefined;
  if (operation) {
    const old = await readOperation<DeliveryRecord>(operation);
    if (old) return old;
  }
  const delivery = await repository.getDeliveryById(deliveryId);
  if (!delivery) throw new NotFoundError('Delivery not found.');
  const volunteerAction = action === 'pickup' || action === 'dispatch';
  if (volunteerAction && delivery.assignedVolunteerId !== actorId) throw new ForbiddenError('You are not assigned to this delivery.');
  if (!volunteerAction && delivery.ngoId !== actorId) throw new NotFoundError('Delivery not found.');
  const expected: DeliveryStatus = action === 'pickup' ? 'ASSIGNED' : action === 'dispatch' ? 'PICKED_UP' : 'IN_TRANSIT';
  if (delivery.status !== expected) throw new ConflictError('This delivery is not ready for that action.');
  const now = new Date().toISOString();
  const updated: DeliveryRecord = { ...delivery, updatedAt: now };
  const writes: TransactionItem[] = [];
  let event: string;
  if (action === 'pickup') {
    updated.status = 'PICKED_UP';
    updated.pickedUpAt = now;
    event = 'DELIVERY_PICKED_UP';
    writes.push(...stockWrites(movement(delivery.reservedAllocations, 'RESERVED', 'PICKED_UP'), now));
  } else if (action === 'dispatch') {
    updated.status = 'IN_TRANSIT';
    updated.dispatchedAt = now;
    event = 'DELIVERY_DISPATCHED';
    writes.push(...stockWrites(movement(delivery.reservedAllocations, 'PICKED_UP', 'IN_TRANSIT'), now));
  } else {
    let discrepancy: ReportDiscrepancyBody | undefined;
    if (action === 'discrepancy') discrepancy = reportDiscrepancyBodySchema.parse(input);
    else {
      const receipt = receiptSchema.parse(input);
      const quantities = receipt.quantities ?? delivery.approvedItems.map((row) => row.quantity);
      if (quantities.length !== delivery.approvedItems.length || quantities.some((quantity, index) => quantity > delivery.approvedItems[index].quantity)) {
        throw new ValidationError('Received quantities must be within the dispatched quantities.');
      }
      const hasShortfall = quantities.some((quantity, index) => quantity < delivery.approvedItems[index].quantity);
      const discrepancyNote = receipt.discrepancy?.trim();
      if (hasShortfall || discrepancyNote) {
        const remaining = new Map(delivery.approvedItems.map((row, index) => [canonicalCategory(row.category), quantities[index]]));
        discrepancy = reportDiscrepancyBodySchema.parse({
          reason: discrepancyNote,
          items: delivery.reservedAllocations.map((row) => {
            const key = canonicalCategory(row.category);
            const receivedQuantity = Math.min(row.quantity, remaining.get(key) ?? 0);
            remaining.set(key, (remaining.get(key) ?? 0) - receivedQuantity);
            return { locationId: row.locationId, category: row.category, receivedQuantity, missingQuantity: row.quantity - receivedQuantity };
          }),
        });
      }
    }
    updated.confirmedAt = now;
    if (discrepancy) {
      const items = validateDiscrepancy(delivery, discrepancy);
      updated.status = 'DISCREPANCY';
      updated.discrepancy = { reason: discrepancy.reason, items, reportedAt: now, reportedBy: actorId };
      const deltas = items.flatMap((row) => [
        ...movement([{ ...row, quantity: row.receivedQuantity }], 'IN_TRANSIT', 'DELIVERED'),
        ...movement([{ ...row, quantity: row.missingQuantity }], 'IN_TRANSIT', 'MISSING'),
      ]);
      writes.push(...stockWrites(deltas, now));
      event = 'DELIVERY_DISCREPANCY_REPORTED';
    } else {
      updated.status = 'DELIVERED';
      writes.push(...stockWrites(movement(delivery.reservedAllocations, 'IN_TRANSIT', 'DELIVERED'), now));
      event = 'DELIVERY_CONFIRMED';
    }
    writes.push({ Update: {
      TableName: requireEnv('NGO_REQUESTS_TABLE'), Key: { requestId: delivery.requestId },
      UpdateExpression: 'SET #s = :completed', ConditionExpression: 'deliveryId = :delivery AND (#s = :approved OR #s = :partial)',
      ExpressionAttributeNames: { '#s': 'status' },
      ExpressionAttributeValues: { ':delivery': deliveryId, ':completed': 'COMPLETED', ':approved': 'APPROVED', ':partial': 'PARTIALLY_APPROVED' },
    } });
  }
  writes.push({ Put: {
    TableName: requireEnv('DELIVERIES_TABLE'), Item: updated,
    ConditionExpression: '#s = :expected AND #actor = :actor',
    ExpressionAttributeNames: { '#s': 'status', '#actor': volunteerAction ? 'assignedVolunteerId' : 'ngoId' },
    ExpressionAttributeValues: { ':expected': expected, ':actor': actorId },
  } });
  return commitMutation(writes, buildAuditLogItem({
    entityType: 'DELIVERY', entityId: deliveryId, action: event, actorId,
    actorRole: volunteerAction ? 'VOLUNTEER' : 'NGO', metadata: { requestId: delivery.requestId },
  }), updated, operation);
}
