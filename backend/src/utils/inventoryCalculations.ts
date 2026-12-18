
import type {
  InventoryRecord,
  InventorySummary,
} from "../repositories/inventoryRepository";

/**
 * Inventory summary for an individual location.
 */
export interface LocationInventorySummary {
  locationId: string;
  summary: InventorySummary;
}

/**
 * Available inventory grouped by category.
 */
export interface CategoryInventorySummary {
  category: string;
  available: number;
}

/**
 * Calculate inventory totals grouped by status.
 *
 * If locationId is provided, only that location is included.
 * Otherwise, all locations are aggregated.
 */
export function calculateInventorySummary(
  records: InventoryRecord[],
  locationId?: string
): InventorySummary {
  const filteredRecords = locationId
    ? records.filter((record) => record.locationId === locationId)
    : records;

  const summary: InventorySummary = {
    totalItems: 0,
    available: 0,
    reserved: 0,
    pickedUp: 0,
    inTransit: 0,
    delivered: 0,
  };

  for (const record of filteredRecords) {
    summary.totalItems += record.quantity;

    switch (record.status) {
      case "AVAILABLE":
        summary.available += record.quantity;
        break;

      case "RESERVED":
        summary.reserved += record.quantity;
        break;

      case "PICKED_UP":
        summary.pickedUp += record.quantity;
        break;

      case "IN_TRANSIT":
        summary.inTransit += record.quantity;
        break;

      case "DELIVERED":
        summary.delivered += record.quantity;
        break;
    }
  }

  return summary;
}

/**
 * Calculate combined AVAILABLE quantities grouped by category.
 *
 * Suitable for NGO-facing inventory summaries.
 * Does not expose location-wise quantities.
 */
export function calculateAvailableByCategory(
  records: InventoryRecord[]
): CategoryInventorySummary[] {
  const categoryTotals = new Map<string, number>();

  for (const record of records) {
    if (record.status !== "AVAILABLE") {
      continue;
    }

    const currentQuantity =
      categoryTotals.get(record.category) ?? 0;

    categoryTotals.set(
      record.category,
      currentQuantity + record.quantity
    );
  }

  return Array.from(categoryTotals.entries())
    .map(([category, available]) => ({
      category,
      available,
    }))
    .sort((a, b) => a.category.localeCompare(b.category));
}

/**
 * Calculate inventory summaries separately for each location.
 *
 * Suitable for Admin and Volunteer inventory views.
 */
export function calculateLocationInventorySummaries(
  records: InventoryRecord[]
): LocationInventorySummary[] {
  const locationIds = [
    ...new Set(records.map((record) => record.locationId)),
  ].sort();

  return locationIds.map((locationId) => ({
    locationId,
    summary: calculateInventorySummary(records, locationId),
  }));
}
