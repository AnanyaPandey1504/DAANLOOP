import { DynamoDBInventoryRepository } from '../../repositories/dynamodbInventoryRepository';
import type { InventoryReadService } from './inventory.interface';
import { canonicalCategory } from './stock-mutations';
import type { RequestedClothingItem, ReservedAllocation } from '../ngo-requests/ngo-requests.types';
import { ConflictError } from '../../shared/errors';

export class RealInventoryReadService implements InventoryReadService {
  constructor(private readonly repository = new DynamoDBInventoryRepository()) {}
  async getAvailableStock(name: string): Promise<number | null> {
    let category: string;
    try { category = canonicalCategory(name); } catch { return null; }
    const records = await this.repository.getInventory({ status: 'AVAILABLE', category });
    return records.reduce((total, row) => total + row.quantity, 0);
  }
  async allocate(items: RequestedClothingItem[]): Promise<ReservedAllocation[]> {
    const records = await this.repository.getInventory({ status: 'AVAILABLE' });
    const allocations: ReservedAllocation[] = [];
    for (const item of items) {
      let remaining = item.quantity;
      for (const record of records.filter((row) => row.category === canonicalCategory(item.category)).sort((a,b) => a.locationId.localeCompare(b.locationId))) {
        const quantity = Math.min(record.quantity, remaining);
        if (quantity > 0) allocations.push({ category: item.category, locationId: record.locationId, quantity });
        remaining -= quantity;
      }
      if (remaining > 0) throw new ConflictError('Insufficient available stock for ' + item.category);
    }
    return allocations;
  }

  async summary() {
    const records = await this.repository.getInventory({ status: 'AVAILABLE' });
    const totals = new Map<string, number>();
    for (const record of records) totals.set(record.category, (totals.get(record.category) ?? 0) + record.quantity);
    return [...totals].map(([category, available]) => ({ category, available }));
  }
}
