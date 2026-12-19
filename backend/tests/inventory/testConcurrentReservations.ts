
import {
  DeleteCommand,
  PutCommand,
} from "@aws-sdk/lib-dynamodb";

import { dynamoDBDocumentClient, requireLocalDynamoDB } from "../../src/config/dynamodb";
import { DynamoDBInventoryRepository } from "../../src/repositories/dynamodbInventoryRepository";
import type { InventoryRecord } from "../../src/repositories/inventoryRepository";
import type { StockAllocation } from "../../src/types/inventory.types";
import type { ReservedAllocation } from "../../src/modules/ngo-requests/ngo-requests.types";
import type { DeliveryDiscrepancyItem } from "../../src/modules/deliveries/deliveries.types";

requireLocalDynamoDB();

const TABLE_NAME =
  process.env.INVENTORY_TABLE_NAME || "DaanLoopInventory";

const repository = new DynamoDBInventoryRepository();

const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

// Reservation test data.
const locationId = `LOC-CONCURRENT-${suffix}`;
const category = "CONCURRENT_BLANKETS";

const duplicateRequestId = `DUPLICATE-${suffix}`;
const requestA = `REQUEST-A-${suffix}`;
const requestB = `REQUEST-B-${suffix}`;

const duplicateAllocation: StockAllocation[] = [
  { locationId, category, quantity: 3 },
];

const competingAllocationA: StockAllocation[] = [
  { locationId, category, quantity: 7 },
];

const competingAllocationB: StockAllocation[] = [
  { locationId, category, quantity: 7 },
];

// Delivery transition test data.
const deliveryLocationId = `LOC-DELIVERY-${suffix}`;
const deliveryCategory = "CONCURRENT_DELIVERY_BLANKETS";
const deliveryRequestId = `DELIVERY-REQUEST-${suffix}`;
const deliveryId = `DELIVERY-${suffix}`;

const deliveryStock: StockAllocation[] = [
  {
    locationId: deliveryLocationId,
    category: deliveryCategory,
    quantity: 10,
  },
];

const deliveryAllocations: ReservedAllocation[] = [
  {
    locationId: deliveryLocationId,
    category: deliveryCategory,
    quantity: 3,
  },
];

// Discrepancy test data.
const discrepancyLocationId = `LOC-DISCREPANCY-${suffix}`;
const discrepancyCategory = "CONCURRENT_DISCREPANCY_COATS";
const discrepancyRequestId = `DISCREPANCY-REQUEST-${suffix}`;
const discrepancyDeliveryId = `DISCREPANCY-DELIVERY-${suffix}`;

const discrepancyStock: StockAllocation[] = [
  {
    locationId: discrepancyLocationId,
    category: discrepancyCategory,
    quantity: 10,
  },
];

const discrepancyAllocations: ReservedAllocation[] = [
  {
    locationId: discrepancyLocationId,
    category: discrepancyCategory,
    quantity: 5,
  },
];

const fingerprint = (items: StockAllocation[]) =>
  JSON.stringify(items);

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`TEST FAILED: ${message}`);
  }

  console.log(`PASS: ${message}`);
}

async function seedInventory(
  targetLocationId: string,
  targetCategory: string,
  quantity: number
): Promise<void> {
  const record: InventoryRecord = {
    PK: targetLocationId,
    SK: `${targetCategory}#AVAILABLE`,
    GSI1PK: "AVAILABLE",
    GSI1SK: `${targetCategory}#${targetLocationId}`,
    locationId: targetLocationId,
    category: targetCategory,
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

async function getQuantity(
  targetLocationId: string,
  targetCategory: string,
  status:
    | "AVAILABLE"
    | "RESERVED"
    | "PICKED_UP"
    | "IN_TRANSIT"
    | "DELIVERED"
    | "DISCREPANCY"
): Promise<number> {
  const item = await repository.getInventoryItem(
    targetLocationId,
    targetCategory,
    status
  );

  return item?.quantity ?? 0;
}

async function cleanup(): Promise<void> {
  const statuses = [
    "AVAILABLE",
    "RESERVED",
    "PICKED_UP",
    "IN_TRANSIT",
    "DELIVERED",
    "DISCREPANCY",
  ];

  const keys = [
    ...statuses.map((status) => ({
      PK: locationId,
      SK: `${category}#${status}`,
    })),

    ...statuses.map((status) => ({
      PK: deliveryLocationId,
      SK: `${deliveryCategory}#${status}`,
    })),

    ...statuses.map((status) => ({
      PK: discrepancyLocationId,
      SK: `${discrepancyCategory}#${status}`,
    })),

    ...[
      duplicateRequestId,
      requestA,
      requestB,
      deliveryRequestId,
      discrepancyRequestId,
    ].map((requestId) => ({
      PK: `REQUEST#${requestId}`,
      SK: "RESERVATION",
    })),

    ...["PICKED_UP", "IN_TRANSIT", "DELIVERED"].map(
      (transitionType) => ({
        PK: `DELIVERY#${deliveryId}`,
        SK: `TRANSITION#${transitionType}`,
      })
    ),

    ...["PICKED_UP", "IN_TRANSIT", "DISCREPANCY"].map(
      (transitionType) => ({
        PK: `DELIVERY#${discrepancyDeliveryId}`,
        SK: `TRANSITION#${transitionType}`,
      })
    ),

    {
      PK: `DELIVERY#${discrepancyDeliveryId}`,
      SK: `DISCREPANCY#${encodeURIComponent(discrepancyLocationId)}#${encodeURIComponent(discrepancyCategory)}`,
    },

    // Cleanup records created by TEST 6 (conflicting discrepancy requests).
    {
      PK: `REQUEST#${discrepancyRequestId}-CONFLICT`,
      SK: "RESERVATION",
    },
    ...["PICKED_UP", "IN_TRANSIT", "DISCREPANCY"].map(
      (transitionType) => ({
        PK: `DELIVERY#${discrepancyDeliveryId}-CONFLICT`,
        SK: `TRANSITION#${transitionType}`,
      })
    ),
    {
      PK: `DELIVERY#${discrepancyDeliveryId}-CONFLICT`,
      SK: `DISCREPANCY#${encodeURIComponent(discrepancyLocationId)}#${encodeURIComponent(discrepancyCategory)}`,
    },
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

// ---------------------------------------------------------
// TEST 1: Same reservation submitted concurrently.
// ---------------------------------------------------------

async function testDuplicateConcurrentRequest(): Promise<void> {
  console.log("\nTEST 1: Same reservation submitted concurrently");

  await seedInventory(locationId, category, 10);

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

  assert(
    results.length === 2,
    "Both reservation callers received a result."
  );

  assert(
    results.every(
      (result) => result.requestId === duplicateRequestId
    ),
    "Both callers received the same reservation."
  );

  assert(
    (await getQuantity(locationId, category, "AVAILABLE")) === 7,
    "Only 3 items were deducted, not 6."
  );

  assert(
    (await getQuantity(locationId, category, "RESERVED")) === 3,
    "Exactly 3 items were reserved."
  );
}

// ---------------------------------------------------------
// TEST 2: Different reservations competing for stock.
// ---------------------------------------------------------

async function testCompetingRequests(): Promise<void> {
  console.log("\nTEST 2: Different requests competing for stock");

  // TEST 1 leaves 3 items in RESERVED. Reset that bucket before reseeding.
  await dynamoDBDocumentClient.send(
    new DeleteCommand({
      TableName: TABLE_NAME,
      Key: {
        PK: locationId,
        SK: `${category}#RESERVED`,
      },
    })
  );

  await seedInventory(locationId, category, 10);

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

  assert(
    successful.length === 1,
    "Exactly one competing reservation succeeded."
  );

  assert(
    failed.length === 1,
    "The other reservation was rejected."
  );

  assert(
    (await getQuantity(locationId, category, "AVAILABLE")) === 3,
    "Exactly 3 items remain AVAILABLE."
  );

  assert(
    (await getQuantity(locationId, category, "RESERVED")) === 7,
    "Exactly 7 items are RESERVED."
  );
}

// ---------------------------------------------------------
// TEST 3: Identical delivery transitions submitted together.
// ---------------------------------------------------------

async function testDuplicateConcurrentDelivery(): Promise<void> {
  console.log(
    "\nTEST 3: Identical delivery transitions submitted concurrently"
  );

  await seedInventory(
    deliveryLocationId,
    deliveryCategory,
    10
  );

  await repository.reserveStock(
    deliveryStock,
    deliveryRequestId,
    fingerprint(deliveryStock)
  );

  const results = await Promise.allSettled([
    repository.transitionInventory(
      deliveryAllocations,
      deliveryId,
      "PICKED_UP"
    ),
    repository.transitionInventory(
      deliveryAllocations,
      deliveryId,
      "PICKED_UP"
    ),
  ]);

  const successful = results.filter(
    (result) => result.status === "fulfilled"
  );

  const failed = results.filter(
    (result) => result.status === "rejected"
  );

  assert(
    successful.length === 2,
    "Both identical delivery callers succeeded."
  );

  assert(
    failed.length === 0,
    "No identical delivery request failed."
  );

  assert(
    (await getQuantity(
      deliveryLocationId,
      deliveryCategory,
      "RESERVED"
    )) === 7,
    "Only 3 items were removed from RESERVED."
  );

  assert(
    (await getQuantity(
      deliveryLocationId,
      deliveryCategory,
      "PICKED_UP"
    )) === 3,
    "Exactly 3 items are PICKED_UP after concurrent retries."
  );
}

// ---------------------------------------------------------
// TEST 4: Conflicting delivery requests submitted together.
// ---------------------------------------------------------

async function testConflictingConcurrentDelivery(): Promise<void> {
  console.log(
    "\nTEST 4: Conflicting delivery requests submitted concurrently"
  );

  const results = await Promise.allSettled([
    repository.transitionInventory(
      deliveryAllocations,
      deliveryId,
      "IN_TRANSIT"
    ),
    repository.transitionInventory(
      [{ ...deliveryAllocations[0], quantity: 2 }],
      deliveryId,
      "IN_TRANSIT"
    ),
  ]);

  const successful = results.filter(
    (result) => result.status === "fulfilled"
  );

  const failed = results.filter(
    (result) => result.status === "rejected"
  );

  assert(
    successful.length === 1,
    "Exactly one conflicting delivery transition succeeded."
  );

  assert(
    failed.length === 1,
    "The conflicting delivery transition was rejected."
  );

  const inTransit = await getQuantity(
    deliveryLocationId,
    deliveryCategory,
    "IN_TRANSIT"
  );

  const pickedUp = await getQuantity(
    deliveryLocationId,
    deliveryCategory,
    "PICKED_UP"
  );

  assert(
    inTransit === 3 || inTransit === 2,
    "Only one requested quantity moved to IN_TRANSIT."
  );

  assert(
    pickedUp + inTransit === 3,
    "Total stock remained unchanged after the conflict."
  );
}

// ---------------------------------------------------------
// TEST 5: Identical discrepancy requests submitted together.
// ---------------------------------------------------------

async function testDuplicateConcurrentDiscrepancy(): Promise<void> {
  console.log(
    "\nTEST 5: Identical discrepancy requests submitted concurrently"
  );

  // Seed 12 so TEST 6 has 2 AVAILABLE items after the initial
  // reservation of 10 items below.
  await seedInventory(
    discrepancyLocationId,
    discrepancyCategory,
    12
  );

  await repository.reserveStock(
    discrepancyStock,
    discrepancyRequestId,
    fingerprint(discrepancyStock)
  );

  await repository.transitionInventory(
    discrepancyAllocations,
    discrepancyDeliveryId,
    "PICKED_UP"
  );

  await repository.transitionInventory(
    discrepancyAllocations,
    discrepancyDeliveryId,
    "IN_TRANSIT"
  );

  const discrepancyItems: DeliveryDiscrepancyItem[] = [
    {
      locationId: discrepancyLocationId,
      category: discrepancyCategory,
      expectedQuantity: 5,
      receivedQuantity: 3,
      missingQuantity: 2,
      notes: "Two coats missing.",
    },
  ];

  const results = await Promise.allSettled([
    repository.recordDeliveryDiscrepancy(
      discrepancyAllocations,
      discrepancyItems,
      discrepancyDeliveryId
    ),
    repository.recordDeliveryDiscrepancy(
      discrepancyAllocations,
      discrepancyItems,
      discrepancyDeliveryId
    ),
  ]);

  const successful = results.filter(
    (result) => result.status === "fulfilled"
  );

  const failed = results.filter(
    (result) => result.status === "rejected"
  );

  assert(
    successful.length === 2,
    "Both identical discrepancy callers succeeded."
  );

  assert(
    failed.length === 0,
    "No identical discrepancy request failed."
  );

  assert(
    (await getQuantity(
      discrepancyLocationId,
      discrepancyCategory,
      "IN_TRANSIT"
    )) === 0,
    "All 5 items were removed from IN_TRANSIT."
  );

  assert(
    (await getQuantity(
      discrepancyLocationId,
      discrepancyCategory,
      "DELIVERED"
    )) === 3,
    "Exactly 3 items moved to DELIVERED."
  );

  assert(
    (await getQuantity(
      discrepancyLocationId,
      discrepancyCategory,
      "DISCREPANCY"
    )) === 2,
    "Exactly 2 items moved to DISCREPANCY."
  );
}

// ---------------------------------------------------------
// TEST 6: Conflicting discrepancy requests submitted together.
// ---------------------------------------------------------

async function testConflictingConcurrentDiscrepancy(): Promise<void> {
  console.log(
    "\nTEST 6: Conflicting discrepancy requests submitted concurrently"
  );

  // This scenario uses a separate delivery ID but the same
  // inventory source. It cannot reuse stock already consumed.
  const secondDeliveryId = `${discrepancyDeliveryId}-CONFLICT`;
  const secondAllocations: ReservedAllocation[] = [
    {
      locationId: discrepancyLocationId,
      category: discrepancyCategory,
      quantity: 2,
    },
  ];

  const secondReservationId = `${discrepancyRequestId}-CONFLICT`;
  const secondStock: StockAllocation[] = [
    {
      locationId: discrepancyLocationId,
      category: discrepancyCategory,
      quantity: 2,
    },
  ];

  await repository.reserveStock(
    secondStock,
    secondReservationId,
    fingerprint(secondStock)
  );

  await repository.transitionInventory(
    secondAllocations,
    secondDeliveryId,
    "PICKED_UP"
  );

  await repository.transitionInventory(
    secondAllocations,
    secondDeliveryId,
    "IN_TRANSIT"
  );

  const firstDiscrepancy: DeliveryDiscrepancyItem[] = [
    {
      locationId: discrepancyLocationId,
      category: discrepancyCategory,
      expectedQuantity: 2,
      receivedQuantity: 1,
      missingQuantity: 1,
      notes: "One missing.",
    },
  ];

  const conflictingDiscrepancy: DeliveryDiscrepancyItem[] = [
    {
      locationId: discrepancyLocationId,
      category: discrepancyCategory,
      expectedQuantity: 2,
      receivedQuantity: 2,
      missingQuantity: 0,
      notes: "Conflicting report.",
    },
  ];

  const results = await Promise.allSettled([
    repository.recordDeliveryDiscrepancy(
      secondAllocations,
      firstDiscrepancy,
      secondDeliveryId
    ),
    repository.recordDeliveryDiscrepancy(
      secondAllocations,
      conflictingDiscrepancy,
      secondDeliveryId
    ),
  ]);

  const successful = results.filter(
    (result) => result.status === "fulfilled"
  );

  const failed = results.filter(
    (result) => result.status === "rejected"
  );

  assert(
    successful.length === 1,
    "Exactly one conflicting discrepancy request succeeded."
  );

  assert(
    failed.length === 1,
    "The conflicting discrepancy request was rejected."
  );

  const delivered = await getQuantity(
    discrepancyLocationId,
    discrepancyCategory,
    "DELIVERED"
  );

  const discrepancy = await getQuantity(
    discrepancyLocationId,
    discrepancyCategory,
    "DISCREPANCY"
  );

  assert(
    delivered === 4 || delivered === 5,
    "Only one discrepancy result affected DELIVERED stock."
  );

  assert(
    discrepancy === 2 || discrepancy === 3,
    "Only one discrepancy result affected missing stock."
  );
}

async function runTests(): Promise<void> {
  try {
    console.log("\nStarting DynamoDB concurrency tests...\n");

    await testDuplicateConcurrentRequest();
    await testCompetingRequests();

    await testDuplicateConcurrentDelivery();
    await testConflictingConcurrentDelivery();

    await testDuplicateConcurrentDiscrepancy();
    await testConflictingConcurrentDiscrepancy();

    console.log("\nAll DynamoDB concurrency tests passed.");
  } finally {
    await cleanup();
  }
}

void runTests().catch((error) => {
  console.error("\nConcurrency tests failed:", error);
  process.exitCode = 1;
});
