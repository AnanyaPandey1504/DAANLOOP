
import { DeleteCommand } from "@aws-sdk/lib-dynamodb";

import { dynamoDBDocumentClient } from "../../src/config/dynamodb";
import { DynamoDBInventoryRepository } from "../../src/repositories/dynamodbInventoryRepository";
import type { InventoryRecord } from "../../src/repositories/inventoryRepository";
import type { StockAllocation } from "../../src/types/inventory.types";

const TABLE_NAME =
  process.env.INVENTORY_TABLE_NAME || "DaanLoopInventory";

const repository = new DynamoDBInventoryRepository();

const locationId = `LOC-TEST-${Date.now()}`;
const category = "TEST_BLANKETS";
const requestId = `TEST-REQUEST-${Date.now()}`;

const allocations: StockAllocation[] = [
  {
    locationId,
    category,
    quantity: 3,
  },
];

const fingerprint = JSON.stringify(allocations);

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`TEST FAILED: ${message}`);
  }

  console.log(`PASS: ${message}`);
}

async function cleanup(): Promise<void> {
  const keys = [
    { PK: locationId, SK: `${category}#AVAILABLE` },
    { PK: locationId, SK: `${category}#RESERVED` },
    { PK: `REQUEST#${requestId}`, SK: "RESERVATION" },
  ];

  await Promise.all(
    keys.map((Key) =>
      dynamoDBDocumentClient.send(
        new DeleteCommand({
          TableName: TABLE_NAME,
          Key,
        })
      )
    )
  );

  console.log("Test records cleaned up.");
}

async function runTests(): Promise<void> {
  try {
    console.log("\nStarting DynamoDB inventory repository tests...\n");

    // TEST 1: Insert initial AVAILABLE inventory.
    const initialRecord: InventoryRecord = {
      PK: locationId,
      SK: `${category}#AVAILABLE`,
      GSI1PK: "AVAILABLE",
      GSI1SK: `${category}#${locationId}`,
      locationId,
      category,
      status: "AVAILABLE",
      quantity: 10,
      version: 1,
      updatedAt: new Date().toISOString(),
    };

    await repository.createInventoryItem(initialRecord);

    const initial = await repository.getInventoryItem(
      locationId,
      category,
      "AVAILABLE"
    );

    assert(
      initial?.quantity === 10,
      "Initial inventory inserted successfully."
    );

    // TEST 2: Reserve 3 items.
    const firstReservation = await repository.reserveStock(
      allocations,
      requestId,
      fingerprint
    );

    assert(
      firstReservation.allocations[0]?.quantity === 3,
      "Reservation created for 3 items."
    );

    const availableAfterReservation =
      await repository.getInventoryItem(
        locationId,
        category,
        "AVAILABLE"
      );

    const reservedAfterReservation =
      await repository.getInventoryItem(
        locationId,
        category,
        "RESERVED"
      );

    assert(
      availableAfterReservation?.quantity === 7,
      "AVAILABLE quantity decreased from 10 to 7."
    );

    assert(
      reservedAfterReservation?.quantity === 3,
      "RESERVED quantity increased from 0 to 3."
    );

    // TEST 3: Repeat the same request.
    const repeatedReservation = await repository.reserveStock(
      allocations,
      requestId,
      fingerprint
    );

    assert(
      repeatedReservation.requestId === requestId,
      "Repeated request returned the existing reservation."
    );

    const availableAfterRetry =
      await repository.getInventoryItem(
        locationId,
        category,
        "AVAILABLE"
      );

    assert(
      availableAfterRetry?.quantity === 7,
      "Repeated request did not reserve stock twice."
    );

    // TEST 4: Same requestId with different allocations.
    let conflictDetected = false;

    try {
      const changedAllocations = [
        { ...allocations[0], quantity: 4 },
      ];

      await repository.reserveStock(
        changedAllocations,
        requestId,
        JSON.stringify(changedAllocations)
      );
    } catch (error) {
      conflictDetected =
        error instanceof Error &&
        error.message.includes("Reservation conflict");
    }

    assert(
      conflictDetected,
      "Different allocations with the same requestId are rejected."
    );

    // TEST 5: Insufficient stock.
    let insufficientStockDetected = false;

    try {
      const excessiveAllocation = [
        { ...allocations[0], quantity: 100 },
      ];

      await repository.reserveStock(
        excessiveAllocation,
        `${requestId}-INSUFFICIENT`,
        JSON.stringify(excessiveAllocation)
      );
    } catch (error) {
      insufficientStockDetected =
        error instanceof Error &&
        error.message.includes("Insufficient available stock");
    }

    assert(
      insufficientStockDetected,
      "Reservation exceeding available stock is rejected."
    );

    // TEST 6: Confirm stock remains unchanged.
    const finalAvailable = await repository.getInventoryItem(
      locationId,
      category,
      "AVAILABLE"
    );

    const finalReserved = await repository.getInventoryItem(
      locationId,
      category,
      "RESERVED"
    );

    assert(
      finalAvailable?.quantity === 7 &&
        finalReserved?.quantity === 3,
      "Failed reservations did not modify inventory."
    );

    console.log("\nAll inventory repository tests passed.");
  } finally {
    await cleanup();
  }
}

void runTests().catch((error) => {
  console.error("\nInventory repository tests failed:", error);
  process.exitCode = 1;
});
