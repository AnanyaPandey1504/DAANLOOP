
import type {
  InventoryDynamoDBItem,
  InventoryStatus,
  StockAllocation,
} from "../types/inventory.types";

import type { ReservedAllocation } from "../modules/ngo-requests/ngo-requests.types";

import type { DeliveryDiscrepancyItem } from "../modules/deliveries/deliveries.types";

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
 * Supported inventory lifecycle transitions.
 */
export type DeliveryTransitionType =
  | "PICKED_UP"
  | "IN_TRANSIT"
  | "DELIVERED";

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

  /**
   * Atomically move inventory through a delivery lifecycle.
   *
   * Transitions:
   * PICKED_UP: RESERVED -> PICKED_UP
   * IN_TRANSIT: PICKED_UP -> IN_TRANSIT
   * DELIVERED: IN_TRANSIT -> DELIVERED
   *
   * The deliveryId and transition type form the idempotency key.
   */
  transitionInventory(
    allocations: ReservedAllocation[],
    deliveryId: string,
    transitionType: DeliveryTransitionType
  ): Promise<void>;

  /**
   * Atomically record a delivery discrepancy.
   *
   * Received quantities move to DELIVERED.
   * Missing quantities move to DISCREPANCY.
   * Discrepancy details and the idempotency record must
   * be persisted in the same DynamoDB transaction.
   */
  recordDeliveryDiscrepancy(
    allocations: ReservedAllocation[],
    discrepancyItems: DeliveryDiscrepancyItem[],
    deliveryId: string
  ): Promise<void>;
}
