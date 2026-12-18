import { ValidationError } from '../../shared/errors';
import type { DeliveryRecord, DeliveryDiscrepancyItem } from './deliveries.types';
import type { ReportDiscrepancyBody } from './deliveries.schema';

export function validateDiscrepancy(delivery: DeliveryRecord, body: ReportDiscrepancyBody): DeliveryDiscrepancyItem[] {
  const key = (locationId: string, category: string) => JSON.stringify([locationId, category]);
  const reserved = new Map<string, number>();
  for (const allocation of delivery.reservedAllocations) {
    const itemKey = key(allocation.locationId, allocation.category);
    if (reserved.has(itemKey)) throw new ValidationError('Duplicate reserved allocation.');
    reserved.set(itemKey, allocation.quantity);
  }
  const seen = new Set<string>();
  const result = body.items.map((item) => {
    const itemKey = key(item.locationId, item.category);
    if (seen.has(itemKey)) throw new ValidationError('Duplicate discrepancy item.');
    seen.add(itemKey);
    const expected = reserved.get(itemKey);
    if (expected === undefined) throw new ValidationError('This allocation is not part of the delivery.');
    if (item.receivedQuantity + item.missingQuantity !== expected) throw new ValidationError('Received and missing quantities must equal expected quantity.');
    return { ...item, expectedQuantity: expected };
  });
  if (seen.size !== reserved.size) throw new ValidationError('Every reserved allocation must be accounted for in discrepancy items');
  return result;
}
