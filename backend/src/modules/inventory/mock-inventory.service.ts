import type { InventoryReadService } from './inventory.interface';

/**
 * TEMPORARY DEVELOPMENT DATA ONLY.
 * Synthetic inventory used until Member 2's Inventory DynamoDB module is integrated.
 */
const TEMPORARY_MOCK_INVENTORY: Record<string, number> = {
  WINTER_JACKETS: 45,
  BLANKETS: 120,
  SWEATERS: 80,
  THERMALS: 60,
  SHAWLS: 35,
  SOCKS: 150,
};

export class MockInventoryService implements InventoryReadService {
  async getAvailableStock(category: string): Promise<number | null> {
    if (!(category in TEMPORARY_MOCK_INVENTORY)) {
      return null;
    }
    return TEMPORARY_MOCK_INVENTORY[category];
  }
}
