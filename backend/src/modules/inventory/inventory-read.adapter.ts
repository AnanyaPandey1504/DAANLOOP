import { isSupportedClothingCategory } from '../../shared/categories';
import type { InventoryService } from '../../services/inventoryService';
import type { InventoryReadService } from './inventory.interface';

/**
 * Production adapter bridging Member 2's InventoryService
 * into Member 3's InventoryReadService interface.
 */
export class InventoryReadAdapter implements InventoryReadService {
  constructor(private readonly inventoryService: InventoryService) {}

  async getAvailableStock(category: string): Promise<number | null> {
    if (!isSupportedClothingCategory(category)) {
      return null;
    }

    const records = await this.inventoryService.getInventory({
      status: 'AVAILABLE',
      category,
    });

    return records.reduce((sum, rec) => sum + rec.quantity, 0);
  }
}
