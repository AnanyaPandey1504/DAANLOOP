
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

export class InventoryService {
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
      throw new Error("Inventory item not found");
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
      throw new Error("Invalid inventory version");
    }

    if (
      !Number.isSafeInteger(input.quantity) ||
      input.quantity < 0
    ) {
      throw new Error("Inventory quantity must be a non-negative integer");
    }

    const existingItem =
      await this.inventoryRepository.getInventoryItem(
        locationId,
        category,
        status
      );

    if (!existingItem) {
      throw new Error("Inventory item not found");
    }

    if (existingItem.version !== expectedVersion) {
      throw new Error(
        "Inventory version conflict. Please refresh and retry."
      );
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
      throw new Error(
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
    if (!requestId || !requestId.trim()) {
      throw new Error("Request ID is required");
    }

    if (!Array.isArray(allocations) || allocations.length === 0) {
      throw new Error("At least one stock allocation is required");
    }

    // Validate and normalize allocations.
    const allocationMap = new Map<string, StockAllocation>();

    for (const allocation of allocations) {
      const { category, locationId, quantity } = allocation;

      if (
        typeof category !== "string" ||
        !category.trim() ||
        typeof locationId !== "string" ||
        !locationId.trim()
      ) {
        throw new Error(
          "Each allocation must contain a valid category and locationId"
        );
      }

      if (
        !Number.isSafeInteger(quantity) ||
        quantity <= 0
      ) {
        throw new Error(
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
          throw new Error("Combined allocation quantity is too large");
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

    // Sort to ensure the same allocations produce the same fingerprint.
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
        requestId.trim(),
        allocationFingerprint
      );

    return reservation.allocations;
  }
}
