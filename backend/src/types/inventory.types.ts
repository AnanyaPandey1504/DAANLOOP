
export type InventoryStatus =
  | "AVAILABLE"
  | "RESERVED"
  | "PICKED_UP"
  | "IN_TRANSIT"
  | "DELIVERED"
  | "MISSING";

/**
 * Represents inventory for one location, category, and status.
 *
 * Each status has a separate DynamoDB record.
 * Example:
 * LOC-01 + BLANKETS#AVAILABLE
 * LOC-01 + BLANKETS#RESERVED
 */
export interface InventoryItem {
  category: string;
  locationId: string;
  quantity: number;
  status: InventoryStatus;
}

/**
 * DynamoDB representation of an inventory record.
 *
 * Base table:
 * PK = locationId
 * SK = category#status
 *
 * GSI1:
 * GSI1PK = status
 * GSI1SK = category#locationId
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
 * Used by the atomic stock reservation operation.
 */
export interface StockAllocation {
  category: string;
  locationId: string;
  quantity: number;
}

/**
 * Clothing quantities recorded during collection verification.
 * These preserve original declared and rejected quantities.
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
