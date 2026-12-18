export type InventoryStatus =
  | "AVAILABLE"
  | "RESERVED"
  | "PICKED_UP"
  | "IN_TRANSIT"
  | "DELIVERED"
  | "MISSING"
  | "DISCREPANCY";

/**
 * Represents inventory for one location, category, and status.
 *
 * Each status has a separate DynamoDB record.
 */
export interface InventoryItem {
  category: string;
  locationId: string;
  quantity: number;
  status: InventoryStatus;
}

/**
 * DynamoDB representation of an inventory record.
 */
export interface InventoryDynamoDBItem extends InventoryItem {
  PK: string;
  SK: string;
  GSI1PK: InventoryStatus;
  GSI1SK: string;
  version: number;
  updatedAt: string;
}

/**
 * Allocation of inventory from a particular collection location.
 */
export interface StockAllocation {
  category: string;
  locationId: string;
  quantity: number;
}

/**
 * Clothing quantities recorded during collection verification.
 */
export interface VerificationItem {
  category: string;
  declaredQuantity: number;
  usableQuantity: number;
  rejectedQuantity: number;
}

export interface BatchVerification {
  batchId: string;
  volunteerId: string;
  items: VerificationItem[];
  verifiedAt: string;
  discrepancyNotes?: string;
}