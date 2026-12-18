import type { ReservedAllocation } from '../ngo-requests/ngo-requests.types';
import type { TransactionItem } from '../../shared/transactions';
import { clothingCategorySchema } from '../donations/donation.schema';
import { ValidationError } from '../../shared/errors';

export type StockStatus = 'AVAILABLE' | 'RESERVED' | 'PICKED_UP' | 'IN_TRANSIT' | 'DELIVERED' | 'MISSING';
type Delta = ReservedAllocation & { status: StockStatus; delta: number };

export const inventoryTable = () => process.env.INVENTORY_TABLE_NAME || 'DaanLoopInventory';

export function canonicalCategory(name: string): string {
  const parsed = clothingCategorySchema.safeParse(name === 'WINTER_JACKETS' ? 'jackets' : name.toLowerCase());
  if (!parsed.success) throw new ValidationError('Unknown clothing category: ' + name);
  return parsed.data;
}

export const movement = (items: ReservedAllocation[], from: StockStatus, to: StockStatus): Delta[] =>
  items.flatMap((item) => [{ ...item, status: from, delta: -item.quantity }, { ...item, status: to, delta: item.quantity }]);

export function stockWrites(deltas: Delta[], timestamp: string): TransactionItem[] {
  const totals = new Map<string, Delta>();
  for (const delta of deltas) {
    const category = canonicalCategory(delta.category);
    if (!Number.isSafeInteger(delta.delta)) throw new ValidationError('Invalid inventory quantity.');
    const key = JSON.stringify([delta.locationId, category, delta.status]);
    const previous = totals.get(key);
    totals.set(key, { ...delta, category, delta: (previous?.delta ?? 0) + delta.delta });
  }
  return [...totals.values()].filter((row) => row.delta !== 0).map((row) => {
    if (!Number.isSafeInteger(row.delta)) throw new ValidationError('Invalid inventory quantity.');
    return { Update: {
      TableName: inventoryTable(),
      Key: { PK: row.locationId, SK: row.category + '#' + row.status },
      UpdateExpression: 'SET #location = :location, #category = :category, #status = :status, GSI1PK = :status, GSI1SK = :index, updatedAt = :timestamp ADD #quantity :delta, #version :one',
      ...(row.delta < 0 ? { ConditionExpression: 'attribute_exists(PK) AND #quantity >= :required' } : {}),
      ExpressionAttributeNames: { '#location': 'locationId', '#category': 'category', '#status': 'status', '#quantity': 'quantity', '#version': 'version' },
      ExpressionAttributeValues: {
        ':location': row.locationId, ':category': row.category, ':status': row.status, ':index': row.category + '#' + row.locationId,
        ':timestamp': timestamp, ':delta': row.delta, ':one': 1, ...(row.delta < 0 ? { ':required': -row.delta } : {}),
      },
    } };
  });
}
