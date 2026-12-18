
import { DeleteCommand, PutCommand } from "@aws-sdk/lib-dynamodb";

import { dynamoDBDocumentClient } from "../../src/config/dynamodb";
import { DynamoDBInventoryRepository } from "../../src/repositories/dynamodbInventoryRepository";
import type { InventoryRecord } from "../../src/repositories/inventoryRepository";
import type { StockAllocation } from "../../src/types/inventory.types";

const TABLE_NAME =
  process.env.INVENTORY_TABLE_NAME || "DaanLoopInventory";

const repository = new DynamoDBInventoryRepository();

const locationId = `LOC-CONCURRENT-${Date.now()}`;
const category = "CONCURRENT_BLANKETS";

const duplicateRequestId = `DUPLICATE-${Date.now()}`;
const requestA = `REQUEST-A-${Date.now()}`;
const requestB = `REQUEST-B-${Date.now()}`;

const duplicateAllocation: StockAllocation[] = [
  { locationId, category, quantity: 3 },
];

const competingAllocationA: StockAllocation[] = [
  { locationId, category, quantity: 7 },
];

const competingAllocationB: StockAllocation[] = [
  { locationId, category, quantity: 7 },
];

const fingerprint = (items: StockAllocation[]) =>
  JSON.stringify(items);

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`TEST FAILED: ${message}`);
  }
  console.log(`PASS: ${message}`);
}

async function seedInventory(quantity: number): Promise<void> {
  const record: InventoryRecord = {
    PK: locationId,
    SK: `${category}#AVAILABLE`,
    GSI1PK: "AVAILABLE",
    GSI1SK: `${category}#${locationId}`,
    locationId,
    category,
    status: "AVAILABLE",
    quantity,
    version: 1,
    updatedAt: new Date().toISOString(),
  };

  await dynamoDBDocumentClient.send(
    new PutCommand({
      TableName: TABLE_NAME,
      Item: record,
    })
  );
}

async function cleanup(): Promise<void> {
  const keys = [
    { PK: locationId, SK: `${category}#AVAILABLE` },
    { PK: locationId, SK: `${category}#RESERVED` },
    { PK: `REQUEST#${duplicateRequestId}`, SK: "RESERVATION" },
    { PK: `REQUEST#${requestA}`, SK: "RESERVATION" },
    { PK: `REQUEST#${requestB}`, SK: "RESERVATION" },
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

  console.log("Concurrency test records cleaned up.");
}

async function testDuplicateConcurrentRequest(): Promise<void> {
  console.log("\nTEST 1: Same request submitted concurrently");

  await seedInventory(10);

  const results = await Promise.all([
    repository.reserveStock(
      duplicateAllocation,
      duplicateRequestId,
      fingerprint(duplicateAllocation)
    ),
    repository.reserveStock(
      duplicateAllocation,
      duplicateRequestId,
      fingerprint(duplicateAllocation)
    ),
  ]);

  const available = await repository.getInventoryItem(
    locationId,
    category,
    "AVAILABLE"
  );

  const reserved = await repository.getInventoryItem(
    locationId,
    category,
    "RESERVED"
  );

  assert(results.length === 2, "Both callers received a result.");

  assert(
    results.every((result) => result.requestId === duplicateRequestId),
    "Both callers received the same reservation."
  );

  assert(
    available?.quantity === 7,
    "Only 3 items were deducted, not 6."
  );

  assert(
    reserved?.quantity === 3,
    "Exactly 3 items were reserved."
  );
}


async function testCompetingRequests(): Promise<void> {
  console.log("\nTEST 2: Different requests competing for stock");

  // Reset RESERVED from Test 1 to isolate this scenario.
  await dynamoDBDocumentClient.send(
    new DeleteCommand({
      TableName: TABLE_NAME,
      Key: {
        PK: locationId,
        SK: `${category}#RESERVED`,
      },
    })
  );

  // Start this scenario with exactly 10 available items.
  await seedInventory(10);

  const results = await Promise.allSettled([
    repository.reserveStock(
      competingAllocationA,
      requestA,
      fingerprint(competingAllocationA)
    ),
    repository.reserveStock(
      competingAllocationB,
      requestB,
      fingerprint(competingAllocationB)
    ),
  ]);

  const successful = results.filter(
    (result) => result.status === "fulfilled"
  );

  const failed = results.filter(
    (result) => result.status === "rejected"
  );

  const available = await repository.getInventoryItem(
    locationId,
    category,
    "AVAILABLE"
  );

  const reserved = await repository.getInventoryItem(
    locationId,
    category,
    "RESERVED"
  );

  assert(
    successful.length === 1,
    "Exactly one competing reservation succeeded."
  );

  assert(
    failed.length === 1,
    "The other reservation was rejected."
  );

  assert(
    available?.quantity === 3,
    "Exactly 3 items remain AVAILABLE."
  );

  assert(
    reserved?.quantity === 7,
    "Exactly 7 items are RESERVED."
  );

  assert(
    available?.quantity !== undefined &&
      available.quantity >= 0,
    "Available inventory never became negative."
  );
}

async function runTests(): Promise<void> {
  try {
    await testDuplicateConcurrentRequest();
    await testCompetingRequests();

    console.log("\nAll concurrency tests passed.");
  } finally {
    await cleanup();
  }
}

void runTests().catch((error) => {
  console.error("\nConcurrency tests failed:", error);
  process.exitCode = 1;
});
