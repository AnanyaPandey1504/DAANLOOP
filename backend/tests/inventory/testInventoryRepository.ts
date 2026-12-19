
import {
  DeleteCommand,
  GetCommand,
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

const testSuffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const locationId = `LOC-TEST-${testSuffix}`;
const category = "TEST_BLANKETS";
const requestId = `TEST-REQUEST-${testSuffix}`;

const deliveryId = `TEST-DELIVERY-${testSuffix}`;

const discrepancyCategory = "TEST_COATS";
const discrepancyRequestId = `TEST-DISCREPANCY-REQUEST-${testSuffix}`;
const discrepancyDeliveryId = `TEST-DISCREPANCY-DELIVERY-${testSuffix}`;

const allocations: StockAllocation[] = [
  {
    locationId,
    category,
    quantity: 3,
  },
];

const deliveryAllocations: ReservedAllocation[] = [
  {
    locationId,
    category,
    quantity: 3,
  },
];

const discrepancyAllocations: ReservedAllocation[] = [
  {
    locationId,
    category: discrepancyCategory,
    quantity: 5,
  },
];

const fingerprint = JSON.stringify(allocations);

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`TEST FAILED: ${message}`);
  }

  console.log(`PASS: ${message}`);
}

async function expectFailure(
  operation: () => Promise<unknown>,
  message: string
): Promise<void> {
  let failed = false;

  try {
    await operation();
  } catch {
    failed = true;
  }

  assert(failed, message);
}

async function seedInventory(
  itemCategory: string,
  quantity: number
): Promise<void> {
  const initialRecord: InventoryRecord = {
    PK: locationId,
    SK: `${itemCategory}#AVAILABLE`,
    GSI1PK: "AVAILABLE",
    GSI1SK: `${itemCategory}#${locationId}`,
    locationId,
    category: itemCategory,
    status: "AVAILABLE",
    quantity,
    version: 1,
    updatedAt: new Date().toISOString(),
  };

  await repository.createInventoryItem(initialRecord);
}

async function getQuantity(
  itemCategory: string,
  status:
    | "AVAILABLE"
    | "RESERVED"
    | "PICKED_UP"
    | "IN_TRANSIT"
    | "DELIVERED"
    | "DISCREPANCY"
): Promise<number> {
  const item = await repository.getInventoryItem(
    locationId,
    itemCategory,
    status
  );

  return item?.quantity ?? 0;
}

async function getDeliveryRecord(
  delivery: string,
  sortKey: string
): Promise<Record<string, unknown> | undefined> {
  const result = await dynamoDBDocumentClient.send(
    new GetCommand({
      TableName: TABLE_NAME,
      Key: {
        PK: `DELIVERY#${delivery}`,
        SK: sortKey,
      },
      ConsistentRead: true,
    })
  );

  return result.Item as Record<string, unknown> | undefined;
}

async function cleanup(): Promise<void> {
  const inventoryStatuses = [
    "AVAILABLE",
    "RESERVED",
    "PICKED_UP",
    "IN_TRANSIT",
    "DELIVERED",
    "DISCREPANCY",
  ];

  const keys = [
    ...[category, discrepancyCategory].flatMap((itemCategory) =>
      inventoryStatuses.map((status) => ({
        PK: locationId,
        SK: `${itemCategory}#${status}`,
      }))
    ),

    {
      PK: `REQUEST#${requestId}`,
      SK: "RESERVATION",
    },
    {
      PK: `REQUEST#${requestId}-INSUFFICIENT`,
      SK: "RESERVATION",
    },
    {
      PK: `REQUEST#${discrepancyRequestId}`,
      SK: "RESERVATION",
    },

    ...["PICKED_UP", "IN_TRANSIT", "DELIVERED"].map(
      (transitionType) => ({
        PK: `DELIVERY#${deliveryId}`,
        SK: `TRANSITION#${transitionType}`,
      })
    ),

    {
      PK: `DELIVERY#${deliveryId}`,
      SK: `TRANSITION#PICKED_UP`,
    },

    {
      PK: `DELIVERY#${discrepancyDeliveryId}`,
      SK: "TRANSITION#PICKED_UP",
    },
    {
      PK: `DELIVERY#${discrepancyDeliveryId}`,
      SK: "TRANSITION#IN_TRANSIT",
    },
    {
      PK: `DELIVERY#${discrepancyDeliveryId}`,
      SK: "TRANSITION#DISCREPANCY",
    },
    {
      PK: `DELIVERY#${discrepancyDeliveryId}`,
      SK: `DISCREPANCY#${encodeURIComponent(locationId)}#${encodeURIComponent(discrepancyCategory)}`,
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

  console.log("Test records cleaned up.");
}

async function runTests(): Promise<void> {
  try {
    console.log(
      "\nStarting DynamoDB inventory repository integration tests...\n"
    );

    // ---------------------------------------------------------
    // PART 1: Existing reservation integration tests
    // ---------------------------------------------------------

    await seedInventory(category, 10);

    // TEST 1: Initial inventory.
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

    assert(
      (await getQuantity(category, "AVAILABLE")) === 7,
      "AVAILABLE quantity decreased from 10 to 7."
    );

    assert(
      (await getQuantity(category, "RESERVED")) === 3,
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

    assert(
      (await getQuantity(category, "AVAILABLE")) === 7,
      "Repeated request did not reserve stock twice."
    );

    // TEST 4: Same requestId with different allocations.
    const changedAllocations = [
      { ...allocations[0], quantity: 4 },
    ];

    await expectFailure(
      () =>
        repository.reserveStock(
          changedAllocations,
          requestId,
          JSON.stringify(changedAllocations)
        ),
      "Different allocations with the same requestId are rejected."
    );

    // TEST 5: Insufficient stock.
    const excessiveAllocation = [
      { ...allocations[0], quantity: 100 },
    ];

    await expectFailure(
      () =>
        repository.reserveStock(
          excessiveAllocation,
          `${requestId}-INSUFFICIENT`,
          JSON.stringify(excessiveAllocation)
        ),
      "Reservation exceeding available stock is rejected."
    );

    // TEST 6: Failed reservations do not modify stock.
    assert(
      (await getQuantity(category, "AVAILABLE")) === 7 &&
        (await getQuantity(category, "RESERVED")) === 3,
      "Failed reservations did not modify inventory."
    );

    // ---------------------------------------------------------
    // PART 2: Delivery transitions
    // ---------------------------------------------------------

    // TEST 7: RESERVED -> PICKED_UP.
    await repository.transitionInventory(
      deliveryAllocations,
      deliveryId,
      "PICKED_UP"
    );

    assert(
      (await getQuantity(category, "RESERVED")) === 0 &&
        (await getQuantity(category, "PICKED_UP")) === 3,
      "PICKED_UP transition moved all 3 reserved items."
    );

    // TEST 8: Identical PICKED_UP retry.
    await repository.transitionInventory(
      deliveryAllocations,
      deliveryId,
      "PICKED_UP"
    );

    assert(
      (await getQuantity(category, "PICKED_UP")) === 3,
      "Repeated PICKED_UP transition did not move stock twice."
    );

    // TEST 9: Conflicting PICKED_UP retry.
    await expectFailure(
      () =>
        repository.transitionInventory(
          [{ ...deliveryAllocations[0], quantity: 2 }],
          deliveryId,
          "PICKED_UP"
        ),
      "Conflicting PICKED_UP retry is rejected."
    );

    assert(
      (await getQuantity(category, "PICKED_UP")) === 3,
      "Conflicting retry did not change inventory."
    );

    // TEST 10: PICKED_UP -> IN_TRANSIT.
    await repository.transitionInventory(
      deliveryAllocations,
      deliveryId,
      "IN_TRANSIT"
    );

    assert(
      (await getQuantity(category, "PICKED_UP")) === 0 &&
        (await getQuantity(category, "IN_TRANSIT")) === 3,
      "IN_TRANSIT transition moved all 3 picked-up items."
    );

    // TEST 11: IN_TRANSIT -> DELIVERED.
    await repository.transitionInventory(
      deliveryAllocations,
      deliveryId,
      "DELIVERED"
    );

    assert(
      (await getQuantity(category, "IN_TRANSIT")) === 0 &&
        (await getQuantity(category, "DELIVERED")) === 3,
      "DELIVERED transition moved all 3 in-transit items."
    );

    // TEST 12: Identical DELIVERED retry.
    await repository.transitionInventory(
      deliveryAllocations,
      deliveryId,
      "DELIVERED"
    );

    assert(
      (await getQuantity(category, "DELIVERED")) === 3,
      "Repeated DELIVERED transition did not move stock twice."
    );

    // ---------------------------------------------------------
    // PART 3: Delivery discrepancy integration tests
    // ---------------------------------------------------------

    await seedInventory(discrepancyCategory, 8);

    const discrepancyStock: StockAllocation[] = [
      {
        locationId,
        category: discrepancyCategory,
        quantity: 5,
      },
    ];

    // TEST 13: Reserve 5 items for discrepancy delivery.
    await repository.reserveStock(
      discrepancyStock,
      discrepancyRequestId,
      JSON.stringify(discrepancyStock)
    );

    assert(
      (await getQuantity(discrepancyCategory, "RESERVED")) === 5,
      "Five items reserved for discrepancy test."
    );

    // TEST 14: Move reserved items to PICKED_UP.
    await repository.transitionInventory(
      discrepancyAllocations,
      discrepancyDeliveryId,
      "PICKED_UP"
    );

    assert(
      (await getQuantity(discrepancyCategory, "PICKED_UP")) === 5,
      "Discrepancy delivery stock marked as PICKED_UP."
    );

    // TEST 15: Move picked-up items to IN_TRANSIT.
    await repository.transitionInventory(
      discrepancyAllocations,
      discrepancyDeliveryId,
      "IN_TRANSIT"
    );

    assert(
      (await getQuantity(discrepancyCategory, "IN_TRANSIT")) === 5,
      "Discrepancy delivery stock marked as IN_TRANSIT."
    );

    const discrepancyItems: DeliveryDiscrepancyItem[] = [
      {
        locationId,
        category: discrepancyCategory,
        expectedQuantity: 5,
        receivedQuantity: 3,
        missingQuantity: 2,
        notes: "Two coats missing during delivery.",
      },
    ];

    // TEST 16: Record partial delivery.
    await repository.recordDeliveryDiscrepancy(
      discrepancyAllocations,
      discrepancyItems,
      discrepancyDeliveryId
    );

    assert(
      (await getQuantity(discrepancyCategory, "IN_TRANSIT")) === 0,
      "Entire expected quantity removed from IN_TRANSIT."
    );

    assert(
      (await getQuantity(discrepancyCategory, "DELIVERED")) === 3,
      "Three received items moved to DELIVERED."
    );

    assert(
      (await getQuantity(discrepancyCategory, "DISCREPANCY")) === 2,
      "Two missing items moved to DISCREPANCY."
    );

    // TEST 17: Verify discrepancy details were persisted.
    const discrepancyRecord = await getDeliveryRecord(
      discrepancyDeliveryId,
      `DISCREPANCY#${encodeURIComponent(locationId)}#${encodeURIComponent(discrepancyCategory)}`
    );

    assert(
      discrepancyRecord?.expectedQuantity === 5 &&
        discrepancyRecord?.receivedQuantity === 3 &&
        discrepancyRecord?.missingQuantity === 2,
      "Discrepancy details persisted correctly in DynamoDB."
    );

    // TEST 18: Identical discrepancy retry.
    await repository.recordDeliveryDiscrepancy(
      discrepancyAllocations,
      discrepancyItems,
      discrepancyDeliveryId
    );

    assert(
      (await getQuantity(discrepancyCategory, "DELIVERED")) === 3 &&
        (await getQuantity(discrepancyCategory, "DISCREPANCY")) === 2,
      "Repeated discrepancy request did not move stock twice."
    );

    // TEST 19: Conflicting discrepancy retry.
    const changedDiscrepancyItems: DeliveryDiscrepancyItem[] = [
      {
        ...discrepancyItems[0],
        receivedQuantity: 4,
        missingQuantity: 1,
        notes: "Conflicting retry.",
      },
    ];

    await expectFailure(
      () =>
        repository.recordDeliveryDiscrepancy(
          discrepancyAllocations,
          changedDiscrepancyItems,
          discrepancyDeliveryId
        ),
      "Conflicting discrepancy retry is rejected."
    );

    assert(
      (await getQuantity(discrepancyCategory, "DELIVERED")) === 3 &&
        (await getQuantity(discrepancyCategory, "DISCREPANCY")) === 2,
      "Conflicting discrepancy retry did not change inventory."
    );

    // TEST 20: Discrepancy quantities must match allocation.
    await expectFailure(
      () =>
        repository.recordDeliveryDiscrepancy(
          discrepancyAllocations,
          [
            {
              ...discrepancyItems[0],
              expectedQuantity: 4,
            },
          ],
          `${discrepancyDeliveryId}-INVALID`
        ),
      "Discrepancy with mismatched expected quantity is rejected."
    );

    console.log(
      "\nAll DynamoDB inventory and delivery integration tests passed."
    );
  } finally {
    await cleanup();
  }
}

void runTests().catch((error) => {
  console.error(
    "\nDynamoDB inventory integration tests failed:",
    error
  );

  process.exitCode = 1;
});
