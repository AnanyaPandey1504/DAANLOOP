
import type {
  InventoryDynamoDBItem,
  InventoryStatus,
  StockAllocation,
} from "../types/inventory.types";

/**
 * Inventory record stored in DynamoDB.
 */
export type InventoryRecord = InventoryDynamoDBItem;

/**
 * Inventory summary grouped by category and status.
 */
export interface InventorySummary {
  totalItems: number;
  available: number;
  reserved: number;
  pickedUp: number;
  inTransit: number;
  delivered: number;
}

/**
 * Persistent record of a successful stock reservation.
 * Used to make repeated reservation requests idempotent.
 */
export interface StockReservationRecord {
  requestId: string;
  allocations: StockAllocation[];
  allocationFingerprint: string;
  createdAt: string;
}

/**
 * Inventory data access contract.
 */
export interface InventoryRepository {
  /**
   * Get inventory records, optionally filtered.
   */
  getInventory(filters?: {
    locationId?: string;
    category?: string;
    status?: InventoryStatus;
  }): Promise<InventoryRecord[]>;

  /**
   * Find one inventory record using its location,
   * category and status.
   */
  getInventoryItem(
    locationId: string,
    category: string,
    status: InventoryStatus
  ): Promise<InventoryRecord | null>;

  /**
   * Get inventory summary.
   * Without locationId, aggregates across all locations.
   */
  getInventorySummary(
    locationId?: string
  ): Promise<InventorySummary>;

  /**
   * Update a specific status record using optimistic
   * concurrency control.
   */
  updateInventory(
    locationId: string,
    category: string,
    status: InventoryStatus,
    quantity: number,
    expectedVersion: number
  ): Promise<InventoryRecord | null>;

  /**
   * Create an inventory record if it does not exist.
   */
  createInventoryItem(
    item: InventoryRecord
  ): Promise<void>;

  /**
   * Atomically reserve stock across multiple locations.
   *
   * Requirements:
   * - Check AVAILABLE quantities.
   * - Decrease AVAILABLE quantities.
   * - Increase RESERVED quantities.
   * - Use conditional writes/version checks.
   * - Store a persistent reservation record.
   * - Return the existing reservation for an identical retry.
   * - Reject reuse of requestId with different allocations.
   * - Roll back all inventory changes if any allocation fails.
   */
  reserveStock(
    allocations: StockAllocation[],
    requestId: string,
    allocationFingerprint: string
  ): Promise<StockReservationRecord>;
}
