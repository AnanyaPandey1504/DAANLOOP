
import type {
  InventoryRepository,
  InventoryRecord,
  InventorySummary,
} from "../repositories/inventoryRepository";

import type {
  InventoryQueryInput,
  InventorySummaryQueryInput,
  UpdateInventoryInput,
} from "../validators/inventoryValidators";

import type {
  InventoryStatus,
  StockAllocation,
} from "../types/inventory.types";

import type {
  ReservedAllocation,
} from "../modules/ngo-requests/ngo-requests.types";

import type {
  DeliveryDiscrepancyItem,
} from "../modules/deliveries/deliveries.types";

import type {
  InventoryDeliveryService,
} from "../modules/deliveries/inventory-delivery.interface";

import {
  InventoryNotFoundError,
  InventoryValidationError,
  InventoryVersionConflictError,
} from "../errors/inventoryErrors";

export class InventoryService implements InventoryDeliveryService {
  constructor(
    private readonly inventoryRepository: InventoryRepository
  ) {}

  /**
   * Retrieve inventory with optional filters.
   */
  async getInventory(
    filters: InventoryQueryInput
  ): Promise<InventoryRecord[]> {
    return this.inventoryRepository.getInventory(filters);
  }

  /**
   * Retrieve one inventory record by location, category and status.
   */
  async getInventoryItem(
    locationId: string,
    category: string,
    status: InventoryStatus
  ): Promise<InventoryRecord> {
    const item = await this.inventoryRepository.getInventoryItem(
      locationId,
      category,
      status
    );

    if (!item) {
      throw new InventoryNotFoundError();
    }

    return item;
  }

  /**
   * Calculate inventory summary.
   */
  async getInventorySummary(
    filters: InventorySummaryQueryInput
  ): Promise<InventorySummary> {
    return this.inventoryRepository.getInventorySummary(
      filters.locationId
    );
  }

  /**
   * Retrieve distinct locations containing inventory records.
   */
  async getInventoryLocations(): Promise<string[]> {
    const records = await this.inventoryRepository.getInventory();

    return [
      ...new Set(records.map((record) => record.locationId)),
    ].sort();
  }

  /**
   * Update a specific inventory status record using
   * optimistic concurrency control.
   */
  async updateInventory(
    locationId: string,
    category: string,
    status: InventoryStatus,
    input: UpdateInventoryInput,
    expectedVersion: number
  ): Promise<InventoryRecord> {
    if (
      !Number.isSafeInteger(expectedVersion) ||
      expectedVersion < 1
    ) {
      throw new InventoryValidationError(
        "Invalid inventory version"
      );
    }

    if (
      !Number.isSafeInteger(input.quantity) ||
      input.quantity < 0
    ) {
      throw new InventoryValidationError(
        "Inventory quantity must be a non-negative integer"
      );
    }

    const existingItem =
      await this.inventoryRepository.getInventoryItem(
        locationId,
        category,
        status
      );

    if (!existingItem) {
      throw new InventoryNotFoundError();
    }

    if (existingItem.version !== expectedVersion) {
      throw new InventoryVersionConflictError();
    }

    const updatedItem =
      await this.inventoryRepository.updateInventory(
        locationId,
        category,
        status,
        input.quantity,
        expectedVersion
      );

    if (!updatedItem) {
      throw new InventoryVersionConflictError(
        "Inventory update failed. The record may have changed. Please refresh and retry."
      );
    }

    return updatedItem;
  }

  /**
   * Atomically reserve stock for an NGO request.
   *
   * Identical retries return the original allocations.
   * Reusing a requestId with different allocations must fail.
   */
  async reserveStock(
    allocations: StockAllocation[],
    requestId: string
  ): Promise<StockAllocation[]> {
    const normalizedRequestId =
      typeof requestId === "string" ? requestId.trim() : "";

    if (!normalizedRequestId) {
      throw new InventoryValidationError(
        "Request ID is required"
      );
    }

    if (!Array.isArray(allocations) || allocations.length === 0) {
      throw new InventoryValidationError(
        "At least one stock allocation is required"
      );
    }

    const allocationMap = new Map<string, StockAllocation>();

    for (const allocation of allocations) {
      if (!allocation || typeof allocation !== "object") {
        throw new InventoryValidationError(
          "Each allocation must be a valid object"
        );
      }

      const { category, locationId, quantity } = allocation;

      if (
        typeof category !== "string" ||
        !category.trim() ||
        typeof locationId !== "string" ||
        !locationId.trim()
      ) {
        throw new InventoryValidationError(
          "Each allocation must contain a valid category and locationId"
        );
      }

      if (
        !Number.isSafeInteger(quantity) ||
        quantity <= 0
      ) {
        throw new InventoryValidationError(
          "Allocation quantity must be a positive safe integer"
        );
      }

      const normalizedCategory = category.trim();
      const normalizedLocationId = locationId.trim();

      const key = JSON.stringify([
        normalizedLocationId,
        normalizedCategory,
      ]);

      const existing = allocationMap.get(key);

      if (existing) {
        const combinedQuantity = existing.quantity + quantity;

        if (!Number.isSafeInteger(combinedQuantity)) {
          throw new InventoryValidationError(
            "Combined allocation quantity is too large"
          );
        }

        existing.quantity = combinedQuantity;
      } else {
        allocationMap.set(key, {
          category: normalizedCategory,
          locationId: normalizedLocationId,
          quantity,
        });
      }
    }

    const normalizedAllocations = Array.from(
      allocationMap.values()
    ).sort((a, b) => {
      const locationComparison =
        a.locationId.localeCompare(b.locationId);

      return locationComparison !== 0
        ? locationComparison
        : a.category.localeCompare(b.category);
    });

    const allocationFingerprint = JSON.stringify(
      normalizedAllocations
    );

    const reservation =
      await this.inventoryRepository.reserveStock(
        normalizedAllocations,
        normalizedRequestId,
        allocationFingerprint
      );

    return reservation.allocations;
  }

  /**
   * Mark reserved clothing as picked up by the volunteer.
   *
   * RESERVED -> PICKED_UP
   */
  async markPickedUp(
    allocations: ReservedAllocation[],
    deliveryId: string
  ): Promise<void> {
    await this.inventoryRepository.transitionInventory(
      allocations,
      deliveryId,
      "PICKED_UP"
    );
  }

  /**
   * Mark picked-up clothing as in transit.
   *
   * PICKED_UP -> IN_TRANSIT
   */
  async markInTransit(
    allocations: ReservedAllocation[],
    deliveryId: string
  ): Promise<void> {
    await this.inventoryRepository.transitionInventory(
      allocations,
      deliveryId,
      "IN_TRANSIT"
    );
  }

  /**
   * Confirm that all allocated clothing was delivered.
   *
   * IN_TRANSIT -> DELIVERED
   */
  async confirmDelivered(
    allocations: ReservedAllocation[],
    deliveryId: string
  ): Promise<void> {
    await this.inventoryRepository.transitionInventory(
      allocations,
      deliveryId,
      "DELIVERED"
    );
  }

  /**
   * Record partially delivered clothing.
   *
   * Received quantities -> DELIVERED
   * Missing quantities -> DISCREPANCY
   *
   * Repository handles atomic stock movements,
   * discrepancy persistence and idempotency.
   */
  async recordDiscrepancy(
    allocations: ReservedAllocation[],
    discrepancyItems: DeliveryDiscrepancyItem[],
    deliveryId: string
  ): Promise<void> {
    await this.inventoryRepository.recordDeliveryDiscrepancy(
      allocations,
      discrepancyItems,
      deliveryId
    );
  }
}
