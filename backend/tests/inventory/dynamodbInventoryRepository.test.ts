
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
} from "../../src/errors/inventoryErrors";

import type {
  InventoryRecord,
  StockReservationRecord,
} from "../../src/repositories/inventoryRepository";

import type { StockAllocation } from "../../src/types/inventory.types";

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
      .mockResolvedValueOnce({
        Item: undefined,
      })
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

    // No transaction should be attempted.
    expect(
      sendMock.mock.calls.some(
        ([command]) => command instanceof TransactWriteCommand
      )
    ).toBe(false);
  });

  it("throws ReservationTransactionConflictError when a transaction fails without a concurrent reservation", async () => {
    const transactionError = Object.assign(
      new Error("Transaction cancelled"),
      {
        name: "TransactionCanceledException",
      }
    );

    sendMock
      .mockResolvedValueOnce({
        Item: undefined,
      })
      .mockResolvedValueOnce({
        Item: availableInventory,
      })
      .mockRejectedValueOnce(transactionError)
      .mockResolvedValueOnce({
        Item: undefined,
      });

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
      .mockResolvedValueOnce({
        Item: undefined,
      })
      .mockResolvedValueOnce({
        Item: availableInventory,
      })
      .mockRejectedValueOnce(
        Object.assign(new Error("Transaction cancelled"), {
          name: "TransactionCanceledException",
        })
      )
      .mockResolvedValueOnce({
        Item: existingReservation,
      });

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
      .mockResolvedValueOnce({
        Item: undefined,
      })
      .mockResolvedValueOnce({
        Item: availableInventory,
      })
      .mockRejectedValueOnce(unexpectedError)
      .mockResolvedValueOnce({
        Item: undefined,
      });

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
      {
        name: "TransactionCanceledException",
      }
    );

    sendMock
      .mockResolvedValueOnce({
        Item: undefined,
      })
      .mockResolvedValueOnce({
        Item: availableInventory,
      })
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
});
