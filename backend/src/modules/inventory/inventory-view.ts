import type { InventoryRecord } from '../../repositories/inventoryRepository';
import { clothingCategorySchema } from '../donations/donation.schema';
import { canonicalCategory } from './stock-mutations';

const fields = { AVAILABLE: 'available', RESERVED: 'reserved', PICKED_UP: 'pickedUp', IN_TRANSIT: 'inTransit', DELIVERED: 'delivered', MISSING: 'missing', DISCREPANCY: 'missing' } as const;
type Counts = Record<typeof fields[keyof typeof fields], number>;
const empty = (): Counts => ({ available: 0, reserved: 0, pickedUp: 0, inTransit: 0, delivered: 0, missing: 0 });

export function inventoryView(records: InventoryRecord[], locationIds: string[]) {
  const summary = new Map(clothingCategorySchema.options.map((category) => [category as string, { category, ...empty() }]));
  const located = new Map<string, Counts & { locationId: string; category: string; version: number }>(locationIds.flatMap((locationId) => clothingCategorySchema.options.map((category) => [locationId + ':' + category, { locationId, category, ...empty(), version: 0 }])));
  for (const record of records) {
    let category: string;
    try {
      category = canonicalCategory(record.category);
    } catch {
      continue;
    }
    const field = fields[record.status];
    const aggregate = summary.get(category);
    const row = located.get(record.locationId + ':' + category);
    if (!aggregate || !row || !field) continue;
    aggregate[field] += record.quantity;
    row[field] += record.quantity;
    row.version = Math.max(row.version, record.version);
  }
  return { inventory: [...summary.values()], inventoryByLocation: [...located.values()] };
}
