
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  GetCommand,
  TransactWriteCommand,
} from "@aws-sdk/lib-dynamodb";

const { sendMock } = vi.hoisted(() => ({
  sendMock: vi.fn(),
}));

vi.mock("../../src/config/dynamodb", () => ({
  dynamoDBDocumentClient: {
    send: sendMock,
  },
}));

import { DynamoDBInventoryRepository } from "../../src/repositories/dynamodbInventoryRepository";

import {
  InventoryValidationError,
  InsufficientStockError,
  ReservationConflictError,
  ReservationTransactionConflictError,
  DeliveryTransitionConflictError,
  DeliveryTransitionTransactionConflictError,
} from "../../src/errors/inventoryErrors";

import type {
  InventoryRecord,
  StockReservationRecord,
} from "../../src/repositories/inventoryRepository";

import type { StockAllocation } from "../../src/types/inventory.types";

import type {
  ReservedAllocation,
} from "../../src/modules/ngo-requests/ngo-requests.types";

import type {
  DeliveryDiscrepancyItem,
} from "../../src/modules/deliveries/deliveries.types";

describe("DynamoDBInventoryRepository", () => {
  let repository: DynamoDBInventoryRepository;

  const requestId = "REQUEST-TEST-001";
  const fingerprint = "allocation-fingerprint-001";

  const allocations: StockAllocation[] = [
    {
      category: "MEN",
      locationId: "LOC-01",
      quantity: 3,
    },
  ];

  const deliveryId = "DELIVERY-TEST-001";

  const deliveryAllocations: ReservedAllocation[] = [
    {
      category: "MEN",
      locationId: "LOC-01",
      quantity: 3,
    },
  ];

  const discrepancyItems: DeliveryDiscrepancyItem[] = [
    {
      locationId: "LOC-01",
      category: "MEN",
      expectedQuantity: 3,
      receivedQuantity: 2,
      missingQuantity: 1,
      notes: "One item missing",
    },
  ];

  const availableInventory: InventoryRecord = {
    PK: "LOC-01",
    SK: "MEN#AVAILABLE",
    GSI1PK: "AVAILABLE",
    GSI1SK: "MEN#LOC-01",
    category: "MEN",
    locationId: "LOC-01",
    quantity: 10,
    status: "AVAILABLE",
    version: 1,
    updatedAt: new Date().toISOString(),
  };

  const reservedInventory: InventoryRecord = {
    ...availableInventory,
    SK: "MEN#RESERVED",
    GSI1PK: "RESERVED",
    status: "RESERVED",
    quantity: 3,
  };

  const pickedUpInventory: InventoryRecord = {
    ...availableInventory,
    SK: "MEN#PICKED_UP",
    GSI1PK: "PICKED_UP",
    status: "PICKED_UP",
    quantity: 3,
  };

  const inTransitInventory: InventoryRecord = {
    ...availableInventory,
    SK: "MEN#IN_TRANSIT",
    GSI1PK: "IN_TRANSIT",
    status: "IN_TRANSIT",
    quantity: 3,
  };

  const existingReservation: StockReservationRecord = {
    requestId,
    allocations,
    allocationFingerprint: fingerprint,
    createdAt: new Date().toISOString(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    repository = new DynamoDBInventoryRepository();
  });

  function getTransactionCommand(): TransactWriteCommand {
    const call = sendMock.mock.calls.find(
      ([command]) => command instanceof TransactWriteCommand
    );

    if (!call) {
      throw new Error("Expected a DynamoDB transaction");
    }

    return call[0] as TransactWriteCommand;
  }

  // Existing reservation tests

  it("rejects an empty allocation list", async () => {
    await expect(
      repository.reserveStock([], requestId, fingerprint)
    ).rejects.toBeInstanceOf(InventoryValidationError);

    expect(sendMock).not.toHaveBeenCalled();
  });

  it("rejects more than 49 allocations", async () => {
    const excessiveAllocations = Array.from(
      { length: 50 },
      (_, index) => ({
        category: `CATEGORY-${index}`,
        locationId: "LOC-01",
        quantity: 1,
      })
    );

    await expect(
      repository.reserveStock(
        excessiveAllocations,
        requestId,
        fingerprint
      )
    ).rejects.toBeInstanceOf(InventoryValidationError);

    expect(sendMock).not.toHaveBeenCalled();
  });

  it("returns an existing reservation for the same request and fingerprint", async () => {
    sendMock.mockResolvedValueOnce({
      Item: existingReservation,
    });

    const result = await repository.reserveStock(
      allocations,
      requestId,
      fingerprint
    );

    expect(result).toEqual(existingReservation);
    expect(sendMock).toHaveBeenCalledTimes(1);
    expect(sendMock.mock.calls[0][0]).toBeInstanceOf(GetCommand);
  });

  it("throws ReservationConflictError when the same request uses different allocations", async () => {
    sendMock.mockResolvedValueOnce({
      Item: existingReservation,
    });

    const changedAllocations: StockAllocation[] = [
      {
        category: "MEN",
        locationId: "LOC-01",
        quantity: 4,
      },
    ];

    await expect(
      repository.reserveStock(
        changedAllocations,
        requestId,
        "different-fingerprint"
      )
    ).rejects.toBeInstanceOf(ReservationConflictError);

    expect(sendMock).toHaveBeenCalledTimes(1);
  });

  it("throws InsufficientStockError when available stock is insufficient", async () => {
    sendMock
      .mockResolvedValueOnce({ Item: undefined })
      .mockResolvedValueOnce({
        Item: {
          ...availableInventory,
          quantity: 2,
        },
      });

    await expect(
      repository.reserveStock(
        allocations,
        requestId,
        fingerprint
      )
    ).rejects.toBeInstanceOf(InsufficientStockError);

    expect(
      sendMock.mock.calls.some(
        ([command]) => command instanceof TransactWriteCommand
      )
    ).toBe(false);
  });

  it("throws ReservationTransactionConflictError when a transaction fails without a concurrent reservation", async () => {
    const transactionError = Object.assign(
      new Error("Transaction cancelled"),
      { name: "TransactionCanceledException" }
    );

    sendMock
      .mockResolvedValueOnce({ Item: undefined })
      .mockResolvedValueOnce({ Item: availableInventory })
      .mockRejectedValueOnce(transactionError)
      .mockResolvedValueOnce({ Item: undefined });

    await expect(
      repository.reserveStock(
        allocations,
        requestId,
        fingerprint
      )
    ).rejects.toBeInstanceOf(
      ReservationTransactionConflictError
    );

    expect(
      sendMock.mock.calls.some(
        ([command]) => command instanceof TransactWriteCommand
      )
    ).toBe(true);
  });

  it("returns the existing reservation after a concurrent same-request retry", async () => {
    sendMock
      .mockResolvedValueOnce({ Item: undefined })
      .mockResolvedValueOnce({ Item: availableInventory })
      .mockRejectedValueOnce(
        Object.assign(new Error("Transaction cancelled"), {
          name: "TransactionCanceledException",
        })
      )
      .mockResolvedValueOnce({ Item: existingReservation });

    const result = await repository.reserveStock(
      allocations,
      requestId,
      fingerprint
    );

    expect(result).toEqual(existingReservation);
    expect(sendMock).toHaveBeenCalledTimes(4);
  });

  it("preserves unexpected DynamoDB transaction errors", async () => {
    const unexpectedError = new Error(
      "DynamoDB service unavailable"
    );

    sendMock
      .mockResolvedValueOnce({ Item: undefined })
      .mockResolvedValueOnce({ Item: availableInventory })
      .mockRejectedValueOnce(unexpectedError)
      .mockResolvedValueOnce({ Item: undefined });

    await expect(
      repository.reserveStock(
        allocations,
        requestId,
        fingerprint
      )
    ).rejects.toBe(unexpectedError);
  });

  it("preserves the original transaction error if reservation rechecking also fails", async () => {
    const transactionError = Object.assign(
      new Error("Transaction cancelled"),
      { name: "TransactionCanceledException" }
    );

    sendMock
      .mockResolvedValueOnce({ Item: undefined })
      .mockResolvedValueOnce({ Item: availableInventory })
      .mockRejectedValueOnce(transactionError)
      .mockRejectedValueOnce(
        new Error("Reservation lookup failed")
      );

    await expect(
      repository.reserveStock(
        allocations,
        requestId,
        fingerprint
      )
    ).rejects.toBeInstanceOf(
      ReservationTransactionConflictError
    );
  });

  // Delivery transition tests

  it("moves RESERVED stock to PICKED_UP in one transaction", async () => {
    sendMock
      .mockResolvedValueOnce({ Item: undefined })
      .mockResolvedValueOnce({ Item: reservedInventory })
      .mockResolvedValueOnce({});

    await repository.transitionInventory(
      deliveryAllocations,
      deliveryId,
      "PICKED_UP"
    );

    const command = getTransactionCommand();
    const items = command.input.TransactItems ?? [];

    expect(items).toHaveLength(3);
    expect(items[0].Update?.Key).toEqual({
      PK: "LOC-01",
      SK: "MEN#RESERVED",
    });
    expect(items[1].Update?.Key).toEqual({
      PK: "LOC-01",
      SK: "MEN#PICKED_UP",
    });
    expect(items[2].Put?.Item).toMatchObject({
      PK: `DELIVERY#${deliveryId}`,
      SK: "TRANSITION#PICKED_UP",
      recordType: "DELIVERY_TRANSITION",
    });
  });

  it("moves PICKED_UP stock to IN_TRANSIT", async () => {
    sendMock
      .mockResolvedValueOnce({ Item: undefined })
      .mockResolvedValueOnce({ Item: pickedUpInventory })
      .mockResolvedValueOnce({});

    await repository.transitionInventory(
      deliveryAllocations,
      deliveryId,
      "IN_TRANSIT"
    );

    const items = getTransactionCommand().input.TransactItems ?? [];

    expect(items).toHaveLength(3);
    expect(items[0].Update?.Key?.SK).toBe("MEN#PICKED_UP");
    expect(items[1].Update?.Key?.SK).toBe("MEN#IN_TRANSIT");
  });

  it("moves IN_TRANSIT stock to DELIVERED", async () => {
    sendMock
      .mockResolvedValueOnce({ Item: undefined })
      .mockResolvedValueOnce({ Item: inTransitInventory })
      .mockResolvedValueOnce({});

    await repository.transitionInventory(
      deliveryAllocations,
      deliveryId,
      "DELIVERED"
    );

    const items = getTransactionCommand().input.TransactItems ?? [];

    expect(items).toHaveLength(3);
    expect(items[0].Update?.Key?.SK).toBe("MEN#IN_TRANSIT");
    expect(items[1].Update?.Key?.SK).toBe("MEN#DELIVERED");
  });

  it("does not move stock again for an identical transition retry", async () => {
    sendMock.mockResolvedValueOnce({
      Item: {
        PK: `DELIVERY#${deliveryId}`,
        SK: "TRANSITION#PICKED_UP",
        fingerprint: JSON.stringify([
          {
            locationId: "LOC-01",
            category: "MEN",
            quantity: 3,
          },
        ]),
      },
    });

    await repository.transitionInventory(
      deliveryAllocations,
      deliveryId,
      "PICKED_UP"
    );

    expect(sendMock).toHaveBeenCalledTimes(1);
    expect(sendMock.mock.calls[0][0]).toBeInstanceOf(GetCommand);
  });

  it("rejects a transition retry with different allocation data", async () => {
    sendMock.mockResolvedValueOnce({
      Item: {
        PK: `DELIVERY#${deliveryId}`,
        SK: "TRANSITION#PICKED_UP",
        fingerprint: "different-fingerprint",
      },
    });

    await expect(
      repository.transitionInventory(
        deliveryAllocations,
        deliveryId,
        "PICKED_UP"
      )
    ).rejects.toBeInstanceOf(DeliveryTransitionConflictError);

    expect(sendMock).toHaveBeenCalledTimes(1);
  });

  it("rejects insufficient source stock without attempting a transaction", async () => {
    sendMock
      .mockResolvedValueOnce({ Item: undefined })
      .mockResolvedValueOnce({
        Item: {
          ...reservedInventory,
          quantity: 1,
        },
      });

    await expect(
      repository.transitionInventory(
        deliveryAllocations,
        deliveryId,
        "PICKED_UP"
      )
    ).rejects.toBeInstanceOf(InsufficientStockError);

    expect(
      sendMock.mock.calls.some(
        ([command]) => command instanceof TransactWriteCommand
      )
    ).toBe(false);
  });

  it("supports allocations across multiple locations in one transaction", async () => {
    const multiLocationAllocations: ReservedAllocation[] = [
      {
        locationId: "LOC-01",
        category: "MEN",
        quantity: 2,
      },
      {
        locationId: "LOC-02",
        category: "MEN",
        quantity: 3,
      },
    ];

    sendMock
      .mockResolvedValueOnce({ Item: undefined })
      .mockResolvedValueOnce({ Item: reservedInventory })
      .mockResolvedValueOnce({
        Item: {
          ...reservedInventory,
          PK: "LOC-02",
          SK: "MEN#RESERVED",
          locationId: "LOC-02",
          GSI1SK: "MEN#LOC-02",
        },
      })
      .mockResolvedValueOnce({});

    await repository.transitionInventory(
      multiLocationAllocations,
      deliveryId,
      "PICKED_UP"
    );

    const items = getTransactionCommand().input.TransactItems ?? [];

    expect(items).toHaveLength(5);
  });

  it("throws a typed transaction conflict when a delivery transaction fails", async () => {
    const transactionError = Object.assign(
      new Error("Transaction cancelled"),
      { name: "TransactionCanceledException" }
    );

    sendMock
      .mockResolvedValueOnce({ Item: undefined })
      .mockResolvedValueOnce({ Item: reservedInventory })
      .mockRejectedValueOnce(transactionError)
      .mockResolvedValueOnce({ Item: undefined });

    await expect(
      repository.transitionInventory(
        deliveryAllocations,
        deliveryId,
        "PICKED_UP"
      )
    ).rejects.toBeInstanceOf(
      DeliveryTransitionTransactionConflictError
    );
  });

  // Discrepancy tests

  it("moves received stock to DELIVERED and missing stock to DISCREPANCY", async () => {
    sendMock
      .mockResolvedValueOnce({ Item: undefined })
      .mockResolvedValueOnce({ Item: inTransitInventory })
      .mockResolvedValueOnce({});

    await repository.recordDeliveryDiscrepancy(
      deliveryAllocations,
      discrepancyItems,
      deliveryId
    );

    const items = getTransactionCommand().input.TransactItems ?? [];

    expect(items).toHaveLength(5);

    expect(items[0].Update?.Key?.SK).toBe("MEN#IN_TRANSIT");
    expect(items[1].Update?.Key?.SK).toBe("MEN#DELIVERED");
    expect(items[2].Update?.Key?.SK).toBe("MEN#DISCREPANCY");

    expect(items[3].Put?.Item).toMatchObject({
      PK: `DELIVERY#${deliveryId}`,
      recordType: "DELIVERY_DISCREPANCY",
      locationId: "LOC-01",
      category: "MEN",
      expectedQuantity: 3,
      receivedQuantity: 2,
      missingQuantity: 1,
    });

    expect(items[4].Put?.Item).toMatchObject({
      PK: `DELIVERY#${deliveryId}`,
      SK: "TRANSITION#DISCREPANCY",
      recordType: "DELIVERY_TRANSITION",
    });
  });

  it("rejects discrepancy quantities that do not match the allocation", async () => {
    const invalidDiscrepancy: DeliveryDiscrepancyItem[] = [
      {
        locationId: "LOC-01",
        category: "MEN",
        expectedQuantity: 3,
        receivedQuantity: 2,
        missingQuantity: 0,
      },
    ];

    await expect(
      repository.recordDeliveryDiscrepancy(
        deliveryAllocations,
        invalidDiscrepancy,
        deliveryId
      )
    ).rejects.toBeInstanceOf(InventoryValidationError);

    expect(sendMock).not.toHaveBeenCalled();
  });

  it("rejects discrepancy input that omits an allocation", async () => {
    await expect(
      repository.recordDeliveryDiscrepancy(
        [
          ...deliveryAllocations,
          {
            locationId: "LOC-02",
            category: "MEN",
            quantity: 2,
          },
        ],
        discrepancyItems,
        deliveryId
      )
    ).rejects.toBeInstanceOf(InventoryValidationError);

    expect(sendMock).not.toHaveBeenCalled();
  });

  it("does not duplicate discrepancy movements on an identical retry", async () => {
    const fingerprint = JSON.stringify({
      allocations: [
        {
          locationId: "LOC-01",
          category: "MEN",
          quantity: 3,
        },
      ],
      discrepancies: [
        {
          locationId: "LOC-01",
          category: "MEN",
          expectedQuantity: 3,
          receivedQuantity: 2,
          missingQuantity: 1,
          notes: "One item missing",
        },
      ],
    });

    sendMock.mockResolvedValueOnce({
      Item: {
        PK: `DELIVERY#${deliveryId}`,
        SK: "TRANSITION#DISCREPANCY",
        fingerprint,
      },
    });

    await repository.recordDeliveryDiscrepancy(
      deliveryAllocations,
      discrepancyItems,
      deliveryId
    );

    expect(sendMock).toHaveBeenCalledTimes(1);
  });

  it("rejects a discrepancy retry with conflicting details", async () => {
    sendMock.mockResolvedValueOnce({
      Item: {
        PK: `DELIVERY#${deliveryId}`,
        SK: "TRANSITION#DISCREPANCY",
        fingerprint: "different-fingerprint",
      },
    });

    await expect(
      repository.recordDeliveryDiscrepancy(
        deliveryAllocations,
        discrepancyItems,
        deliveryId
      )
    ).rejects.toBeInstanceOf(DeliveryTransitionConflictError);

    expect(sendMock).toHaveBeenCalledTimes(1);
  });

  it("preserves zero missing quantities without creating a DISCREPANCY stock update", async () => {
    const fullyReceived: DeliveryDiscrepancyItem[] = [
      {
        locationId: "LOC-01",
        category: "MEN",
        expectedQuantity: 3,
        receivedQuantity: 3,
        missingQuantity: 0,
      },
    ];

    sendMock
      .mockResolvedValueOnce({ Item: undefined })
      .mockResolvedValueOnce({ Item: inTransitInventory })
      .mockResolvedValueOnce({});

    await repository.recordDeliveryDiscrepancy(
      deliveryAllocations,
      fullyReceived,
      deliveryId
    );

    const items = getTransactionCommand().input.TransactItems ?? [];

    expect(items).toHaveLength(4);
    expect(
      items.some(
        (item) =>
          item.Update?.Key?.SK === "MEN#DISCREPANCY"
      )
    ).toBe(false);
  });
});
