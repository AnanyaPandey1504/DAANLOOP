
import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { InventoryService } from "../../src/services/inventoryService";
import type { InventoryRepository } from "../../src/repositories/inventoryRepository";

import {
  InventoryNotFoundError,
  InventoryValidationError,
  InventoryVersionConflictError,
} from "../../src/errors/inventoryErrors";

describe("InventoryService", () => {
  const repository = {
    getInventory: vi.fn(),
    getInventoryItem: vi.fn(),
    getInventorySummary: vi.fn(),
    updateInventory: vi.fn(),
    createInventoryItem: vi.fn(),
    reserveStock: vi.fn(),
    transitionInventory: vi.fn(),
    recordDeliveryDiscrepancy: vi.fn(),
  };

  const inventoryService = new InventoryService(
    repository as unknown as InventoryRepository
  );

  beforeEach(() => {
    vi.resetAllMocks();
  });

  describe("getInventory", () => {
    it("forwards filters to the repository", async () => {
      const records = [
        {
          category: "Blankets",
          locationId: "LOC-01",
          quantity: 10,
          status: "AVAILABLE",
        },
      ];

      repository.getInventory.mockResolvedValue(records);

      const result = await inventoryService.getInventory({
        locationId: "LOC-01",
      });

      expect(result).toEqual(records);
      expect(repository.getInventory).toHaveBeenCalledWith({
        locationId: "LOC-01",
      });
    });

    it("propagates repository errors", async () => {
      const error = new Error("Database unavailable");
      repository.getInventory.mockRejectedValue(error);

      await expect(
        inventoryService.getInventory({})
      ).rejects.toBe(error);
    });
  });

  describe("getInventoryItem", () => {
    it("returns an existing inventory item", async () => {
      const item = {
        category: "Blankets",
        locationId: "LOC-01",
        quantity: 10,
        status: "AVAILABLE" as const,
      };

      repository.getInventoryItem.mockResolvedValue(item);

      const result = await inventoryService.getInventoryItem(
        "LOC-01",
        "Blankets",
        "AVAILABLE"
      );

      expect(result).toEqual(item);
      expect(repository.getInventoryItem).toHaveBeenCalledWith(
        "LOC-01",
        "Blankets",
        "AVAILABLE"
      );
    });

    it("throws InventoryNotFoundError when the item does not exist", async () => {
      repository.getInventoryItem.mockResolvedValue(null);

      await expect(
        inventoryService.getInventoryItem(
          "LOC-01",
          "Blankets",
          "AVAILABLE"
        )
      ).rejects.toBeInstanceOf(InventoryNotFoundError);
    });
  });

  describe("getInventorySummary", () => {
    it("forwards the location filter to the repository", async () => {
      const summary = {
        totalItems: 100,
        available: 60,
        reserved: 20,
        pickedUp: 10,
        inTransit: 5,
        delivered: 5,
      };

      repository.getInventorySummary.mockResolvedValue(summary);

      const result = await inventoryService.getInventorySummary({
        locationId: "LOC-01",
      });

      expect(result).toEqual(summary);
      expect(repository.getInventorySummary).toHaveBeenCalledWith(
        "LOC-01"
      );
    });

    it("requests an overall summary when no location is supplied", async () => {
      repository.getInventorySummary.mockResolvedValue({
        totalItems: 0,
        available: 0,
        reserved: 0,
        pickedUp: 0,
        inTransit: 0,
        delivered: 0,
      });

      await inventoryService.getInventorySummary({});

      expect(repository.getInventorySummary).toHaveBeenCalledWith(
        undefined
      );
    });
  });

  describe("getInventoryLocations", () => {
    it("returns unique locations in sorted order", async () => {
      repository.getInventory.mockResolvedValue([
        {
          category: "Blankets",
          locationId: "LOC-03",
          quantity: 10,
          status: "AVAILABLE",
        },
        {
          category: "Clothes",
          locationId: "LOC-01",
          quantity: 5,
          status: "AVAILABLE",
        },
        {
          category: "Shoes",
          locationId: "LOC-03",
          quantity: 8,
          status: "AVAILABLE",
        },
        {
          category: "Blankets",
          locationId: "LOC-02",
          quantity: 4,
          status: "AVAILABLE",
        },
      ]);

      const result =
        await inventoryService.getInventoryLocations();

      expect(result).toEqual([
        "LOC-01",
        "LOC-02",
        "LOC-03",
      ]);

      expect(repository.getInventory).toHaveBeenCalledWith();
    });

    it("returns an empty array when inventory is empty", async () => {
      repository.getInventory.mockResolvedValue([]);

      const result =
        await inventoryService.getInventoryLocations();

      expect(result).toEqual([]);
    });
  });

  describe("updateInventory", () => {
    const input = {
      quantity: 15,
      reason: "Verified stock adjustment",
    };

    const existingItem = {
      category: "Blankets",
      locationId: "LOC-01",
      quantity: 10,
      status: "AVAILABLE" as const,
      version: 1,
    };

    it("updates inventory when the expected version matches", async () => {
      const updatedItem = {
        ...existingItem,
        quantity: 15,
        version: 2,
      };

      repository.getInventoryItem.mockResolvedValue(existingItem);
      repository.updateInventory.mockResolvedValue(updatedItem);

      const result = await inventoryService.updateInventory(
        "LOC-01",
        "Blankets",
        "AVAILABLE",
        input,
        1
      );

      expect(result).toEqual(updatedItem);

      expect(repository.updateInventory).toHaveBeenCalledWith(
        "LOC-01",
        "Blankets",
        "AVAILABLE",
        15,
        1
      );
    });

    it("rejects an invalid expected version", async () => {
      await expect(
        inventoryService.updateInventory(
          "LOC-01",
          "Blankets",
          "AVAILABLE",
          input,
          0
        )
      ).rejects.toBeInstanceOf(InventoryValidationError);

      expect(repository.getInventoryItem).not.toHaveBeenCalled();
    });

    it("rejects a negative quantity", async () => {
      await expect(
        inventoryService.updateInventory(
          "LOC-01",
          "Blankets",
          "AVAILABLE",
          {
            quantity: -5,
            reason: "Invalid adjustment",
          },
          1
        )
      ).rejects.toBeInstanceOf(InventoryValidationError);

      expect(repository.getInventoryItem).not.toHaveBeenCalled();
    });

    it("throws when the inventory item does not exist", async () => {
      repository.getInventoryItem.mockResolvedValue(null);

      await expect(
        inventoryService.updateInventory(
          "LOC-01",
          "Blankets",
          "AVAILABLE",
          input,
          1
        )
      ).rejects.toBeInstanceOf(InventoryNotFoundError);

      expect(repository.updateInventory).not.toHaveBeenCalled();
    });

    it("throws a version conflict when the stored version differs", async () => {
      repository.getInventoryItem.mockResolvedValue({
        ...existingItem,
        version: 2,
      });

      await expect(
        inventoryService.updateInventory(
          "LOC-01",
          "Blankets",
          "AVAILABLE",
          input,
          1
        )
      ).rejects.toBeInstanceOf(InventoryVersionConflictError);

      expect(repository.updateInventory).not.toHaveBeenCalled();
    });

    it("throws a version conflict when the repository update returns null", async () => {
      repository.getInventoryItem.mockResolvedValue(existingItem);
      repository.updateInventory.mockResolvedValue(null);

      await expect(
        inventoryService.updateInventory(
          "LOC-01",
          "Blankets",
          "AVAILABLE",
          input,
          1
        )
      ).rejects.toBeInstanceOf(InventoryVersionConflictError);
    });
  });

  describe("reserveStock", () => {
    it("merges duplicate allocations and sorts them before reservation", async () => {
      repository.reserveStock.mockImplementation(
        async (allocations, requestId, allocationFingerprint) => ({
          requestId,
          allocations,
          allocationFingerprint,
          createdAt: "2026-12-18T00:00:00.000Z",
        })
      );

      await inventoryService.reserveStock(
        [
          {
            category: "Blankets",
            locationId: "LOC-02",
            quantity: 3,
          },
          {
            category: "Clothes",
            locationId: "LOC-01",
            quantity: 2,
          },
          {
            category: "Blankets",
            locationId: "LOC-02",
            quantity: 4,
          },
          {
            category: "Blankets",
            locationId: "LOC-01",
            quantity: 1,
          },
        ],
        "REQ-001"
      );

      const expectedAllocations = [
        {
          category: "Blankets",
          locationId: "LOC-01",
          quantity: 1,
        },
        {
          category: "Clothes",
          locationId: "LOC-01",
          quantity: 2,
        },
        {
          category: "Blankets",
          locationId: "LOC-02",
          quantity: 7,
        },
      ];

      expect(repository.reserveStock).toHaveBeenCalledOnce();

      const [allocations, requestId, fingerprint] =
        repository.reserveStock.mock.calls[0];

      expect(allocations).toEqual(expectedAllocations);
      expect(requestId).toBe("REQ-001");
      expect(fingerprint).toBe(
        JSON.stringify(expectedAllocations)
      );
    });

    it("trims the request ID before reservation", async () => {
      repository.reserveStock.mockImplementation(
        async (allocations, requestId, allocationFingerprint) => ({
          requestId,
          allocations,
          allocationFingerprint,
          createdAt: "2026-12-18T00:00:00.000Z",
        })
      );

      await inventoryService.reserveStock(
        [
          {
            category: "Blankets",
            locationId: "LOC-01",
            quantity: 2,
          },
        ],
        "  REQ-002  "
      );

      expect(repository.reserveStock.mock.calls[0][1]).toBe(
        "REQ-002"
      );
    });

    it("rejects an empty request ID", async () => {
      await expect(
        inventoryService.reserveStock(
          [
            {
              category: "Blankets",
              locationId: "LOC-01",
              quantity: 2,
            },
          ],
          " "
        )
      ).rejects.toBeInstanceOf(InventoryValidationError);

      expect(repository.reserveStock).not.toHaveBeenCalled();
    });

    it("rejects an empty allocation list", async () => {
      await expect(
        inventoryService.reserveStock([], "REQ-003")
      ).rejects.toBeInstanceOf(InventoryValidationError);

      expect(repository.reserveStock).not.toHaveBeenCalled();
    });

    it("rejects a non-positive allocation quantity", async () => {
      await expect(
        inventoryService.reserveStock(
          [
            {
              category: "Blankets",
              locationId: "LOC-01",
              quantity: 0,
            },
          ],
          "REQ-004"
        )
      ).rejects.toBeInstanceOf(InventoryValidationError);

      expect(repository.reserveStock).not.toHaveBeenCalled();
    });

    it("rejects missing allocation category", async () => {
      await expect(
        inventoryService.reserveStock(
          [
            {
              category: " ",
              locationId: "LOC-01",
              quantity: 2,
            },
          ],
          "REQ-005"
        )
      ).rejects.toBeInstanceOf(InventoryValidationError);

      expect(repository.reserveStock).not.toHaveBeenCalled();
    });

    it("rejects missing allocation location", async () => {
      await expect(
        inventoryService.reserveStock(
          [
            {
              category: "Blankets",
              locationId: " ",
              quantity: 2,
            },
          ],
          "REQ-006"
        )
      ).rejects.toBeInstanceOf(InventoryValidationError);

      expect(repository.reserveStock).not.toHaveBeenCalled();
    });

    it("propagates repository reservation errors", async () => {
      const error = new Error("Reservation failed");

      repository.reserveStock.mockRejectedValue(error);

      await expect(
        inventoryService.reserveStock(
          [
            {
              category: "Blankets",
              locationId: "LOC-01",
              quantity: 2,
            },
          ],
          "REQ-007"
        )
      ).rejects.toBe(error);
    });
  });

  describe("delivery transitions", () => {
    const allocations = [
      {
        locationId: "LOC-01",
        category: "Blankets",
        quantity: 10,
      },
      {
        locationId: "LOC-02",
        category: "Clothes",
        quantity: 5,
      },
    ];

    it("marks allocated stock as picked up", async () => {
      repository.transitionInventory.mockResolvedValue(undefined);

      await inventoryService.markPickedUp(
        allocations,
        "DEL-001"
      );

      expect(repository.transitionInventory).toHaveBeenCalledWith(
        allocations,
        "DEL-001",
        "PICKED_UP"
      );
    });

    it("marks picked-up stock as in transit", async () => {
      repository.transitionInventory.mockResolvedValue(undefined);

      await inventoryService.markInTransit(
        allocations,
        "DEL-001"
      );

      expect(repository.transitionInventory).toHaveBeenCalledWith(
        allocations,
        "DEL-001",
        "IN_TRANSIT"
      );
    });

    it("confirms delivered stock", async () => {
      repository.transitionInventory.mockResolvedValue(undefined);

      await inventoryService.confirmDelivered(
        allocations,
        "DEL-001"
      );

      expect(repository.transitionInventory).toHaveBeenCalledWith(
        allocations,
        "DEL-001",
        "DELIVERED"
      );
    });

    it("records delivery discrepancies", async () => {
      repository.recordDeliveryDiscrepancy.mockResolvedValue(
        undefined
      );

      const discrepancyItems = [
        {
          locationId: "LOC-01",
          category: "Blankets",
          expectedQuantity: 10,
          receivedQuantity: 8,
          missingQuantity: 2,
          notes: "Two blankets missing",
        },
        {
          locationId: "LOC-02",
          category: "Clothes",
          expectedQuantity: 5,
          receivedQuantity: 5,
          missingQuantity: 0,
        },
      ];

      await inventoryService.recordDiscrepancy(
        allocations,
        discrepancyItems,
        "DEL-001"
      );

      expect(
        repository.recordDeliveryDiscrepancy
      ).toHaveBeenCalledWith(
        allocations,
        discrepancyItems,
        "DEL-001"
      );
    });

    it("propagates repository transition errors", async () => {
      const error = new Error("Delivery transition failed");

      repository.transitionInventory.mockRejectedValue(error);

      await expect(
        inventoryService.markPickedUp(
          allocations,
          "DEL-002"
        )
      ).rejects.toBe(error);
    });

    it("propagates repository discrepancy errors", async () => {
      const error = new Error("Discrepancy recording failed");

      repository.recordDeliveryDiscrepancy.mockRejectedValue(
        error
      );

      await expect(
        inventoryService.recordDiscrepancy(
          allocations,
          [
            {
              locationId: "LOC-01",
              category: "Blankets",
              expectedQuantity: 10,
              receivedQuantity: 8,
              missingQuantity: 2,
            },
            {
              locationId: "LOC-02",
              category: "Clothes",
              expectedQuantity: 5,
              receivedQuantity: 5,
              missingQuantity: 0,
            },
          ],
          "DEL-003"
        )
      ).rejects.toBe(error);
    });
  });
});
