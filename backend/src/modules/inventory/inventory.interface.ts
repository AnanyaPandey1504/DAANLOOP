export interface InventoryItemSummary {
  category: string;
  availableQuantity: number;
}

/**
 * Abstraction for reading available inventory.
 * Member 2 will provide the DynamoDB-backed implementation during integration.
 */
export interface InventoryReadService {
  getAvailableStock(category: string): Promise<number | null>;
}
