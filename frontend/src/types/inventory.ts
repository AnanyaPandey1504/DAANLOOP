import type { ClothingCategory } from './donation';

export interface InventoryRecord {
  category: ClothingCategory;
  verifiedQuantity: number;
  availableQuantity: number;
  reservedQuantity: number;
  pickedUpQuantity: number;
  inTransitQuantity: number;
  deliveredQuantity: number;
  version: number;
  updatedAt: string;
}
