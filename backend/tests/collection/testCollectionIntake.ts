
import {
  DeleteCommand,
  PutCommand,
} from "@aws-sdk/lib-dynamodb";

import { dynamoDBDocumentClient } from "../../src/config/dynamodb";
import { DynamoDBCollectionRepository } from "../../src/repositories/dynamodbCollectionRepository";
import { DynamoDBInventoryRepository } from "../../src/repositories/dynamodbInventoryRepository";

import type {
  CollectionBatch,
  BatchVerification,
} from "../../src/types/collection.types";

import type {
  InventoryIntakeAllocation,
} from "../../src/repositories/collectionRepository";

const COLLECTION_TABLE =
  process.env.COLLECTION_TABLE_NAME || "DaanLoopCollections";

const INVENTORY_TABLE =
  process.env.INVENTORY_TABLE_NAME || "DaanLoopInventory";

const collectionRepository = new DynamoDBCollectionRepository();
const inventoryRepository = new DynamoDBInventoryRepository();

const testSuffix = `${Date.now()}-${Math.random()
  .toString(36)
  .slice(2, 8)}`;

const locationId = `LOC-INTAKE-TEST-${testSuffix}`;

const batchId = `BATCH-INTAKE-TEST-${testSuffix}`;
const rollbackBatchId = `BATCH-ROLLBACK-TEST-${testSuffix}`;
const concurrentBatchId = `BATCH-CONCURRENT-TEST-${testSuffix}`;
const conflictBatchId = `BATCH-CONFLICT-TEST-${testSuffix}`;

const volunteerId = `VOLUNTEER-TEST-${testSuffix}`;

const clothesCategory = `TEST_CLOTHES_${testSuffix}`;
const foodCategory = `TEST_FOOD_${testSuffix}`;
const rollbackCategory = `TEST_ROLLBACK_${testSuffix}`;

const concurrentCategory = `TEST_CONCURRENT_${testSuffix}`;

const conflictCategoryA = `TEST_CONFLICT_A_${testSuffix}`;
const conflictCategoryB = `TEST_CONFLICT_B_${testSuffix}`;

const inventoryIncrements: InventoryIntakeAllocation[] = [
  {
    locationId,
    category: clothesCategory,
    quantity: 8,
  },
  {
    locationId,
    category: foodCategory,
    quantity: 3,
  },
];

const verification: BatchVerification = {
  batchId,
  volunteerId,
  items: [
    {
      category: clothesCategory,
      declaredQuantity: 10,
      usableQuantity: 8,
      rejectedQuantity: 2,
    },
    {
      category: foodCategory,
      declaredQuantity: 5,
      usableQuantity: 3,
      rejectedQuantity: 2,
    },
  ],
  verifiedAt: new Date().toISOString(),
  discrepancyNotes: "Integration test verification",
};

const fingerprint = JSON.stringify({
  batchId,
  volunteerId,
  items: [
    {
      category: clothesCategory,
      declaredQuantity: 10,
      usableQuantity: 8,
      rejectedQuantity: 2,
    },
    {
      category: foodCategory,
      declaredQuantity: 5,
      usableQuantity: 3,
      rejectedQuantity: 2,
    },
  ],
  discrepancyNotes: "Integration test verification",
});

function assert(
  condition: boolean,
  message: string
): void {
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

async function getAvailableQuantity(
  category: string
): Promise<number> {
  const item = await inventoryRepository.getInventoryItem(
    locationId,
    category,
    "AVAILABLE"
  );

  return item?.quantity ?? 0;
}

function createBatch(
  id: string,
  status: CollectionBatch["status"]
): CollectionBatch {
  const now = new Date().toISOString();

  return {
    batchId: id,
    locationId,
    donationIds: [`TEST-DONATION-${id}`],
    assignedVolunteerId: volunteerId,
    status,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Insert a batch directly into DynamoDB.
 * This test focuses on verification and inventory intake,
 * not donation claiming.
 */
async function seedBatch(
  batch: CollectionBatch
): Promise<void> {
  await dynamoDBDocumentClient.send(
    new PutCommand({
      TableName: COLLECTION_TABLE,
      Item: {
        PK: `BATCH#${batch.batchId}`,
        SK: "METADATA",
        ...batch,
      },
      ConditionExpression:
        "attribute_not_exists(PK) AND attribute_not_exists(SK)",
    })
  );
}

async function cleanup(): Promise<void> {
  const batchIds = [
    batchId,
    rollbackBatchId,
    concurrentBatchId,
    conflictBatchId,
  ];

  const inventoryCategories = [
    clothesCategory,
    foodCategory,
    rollbackCategory,
    concurrentCategory,
    conflictCategoryA,
    conflictCategoryB,
  ];

  const collectionKeys = batchIds.flatMap((id) => [
    {
      PK: `BATCH#${id}`,
      SK: "METADATA",
    },
    {
      PK: `VERIFICATION#${id}`,
      SK: "INTAKE",
    },
  ]);

  const inventoryKeys = inventoryCategories.flatMap(
    (category) =>
      [
        "AVAILABLE",
        "RESERVED",
        "PICKED_UP",
        "IN_TRANSIT",
        "DELIVERED",
        "DISCREPANCY",
      ].map((status) => ({
        PK: locationId,
        SK: `${category}#${status}`,
      }))
  );

  await Promise.all([
    ...collectionKeys.map((Key) =>
      dynamoDBDocumentClient.send(
        new DeleteCommand({
          TableName: COLLECTION_TABLE,
          Key,
        })
      )
    ),

    ...inventoryKeys.map((Key) =>
      dynamoDBDocumentClient.send(
        new DeleteCommand({
          TableName: INVENTORY_TABLE,
          Key,
        })
      )
    ),
  ]);

  console.log("Collection intake test records cleaned up.");
}

async function runTests(): Promise<void> {
  try {
    console.log(
      "\nStarting DynamoDB collection intake integration tests...\n"
    );

    // ---------------------------------------------------------
    // TEST 1: Seed a collected batch.
    // ---------------------------------------------------------

    await seedBatch(
      createBatch(batchId, "COLLECTED")
    );

    const createdBatch =
      await collectionRepository.getBatch(batchId);

    assert(
      createdBatch?.status === "COLLECTED",
      "Collected batch inserted successfully."
    );

    // ---------------------------------------------------------
    // TEST 2: Verify batch and add usable quantities.
    // ---------------------------------------------------------

    const result =
      await collectionRepository.saveVerificationAndIntake(
        batchId,
        "COLLECTED",
        verification,
        "PARTIALLY_VERIFIED",
        inventoryIncrements,
        fingerprint
      );

    assert(
      result?.status === "PARTIALLY_VERIFIED",
      "Batch verification and inventory intake completed."
    );

    // ---------------------------------------------------------
    // TEST 3: Verify inventory quantities.
    // ---------------------------------------------------------

    assert(
      (await getAvailableQuantity(clothesCategory)) === 8,
      "Eight usable clothes added to AVAILABLE inventory."
    );

    assert(
      (await getAvailableQuantity(foodCategory)) === 3,
      "Three usable food items added to AVAILABLE inventory."
    );

    // ---------------------------------------------------------
    // TEST 4: Identical verification retry.
    // ---------------------------------------------------------

    const retryVerification: BatchVerification = {
      ...verification,
      verifiedAt: new Date().toISOString(),
    };

    const retryResult =
      await collectionRepository.saveVerificationAndIntake(
        batchId,
        "COLLECTED",
        retryVerification,
        "PARTIALLY_VERIFIED",
        inventoryIncrements,
        fingerprint
      );

    assert(
      retryResult?.status === "PARTIALLY_VERIFIED",
      "Identical verification retry returned the existing batch."
    );

    assert(
      (await getAvailableQuantity(clothesCategory)) === 8,
      "Identical retry did not add clothes twice."
    );

    assert(
      (await getAvailableQuantity(foodCategory)) === 3,
      "Identical retry did not add food twice."
    );

    // ---------------------------------------------------------
    // TEST 5: Conflicting verification retry.
    // ---------------------------------------------------------

    const conflictingFingerprint = JSON.stringify({
      ...JSON.parse(fingerprint),
      items: [
        {
          category: clothesCategory,
          declaredQuantity: 10,
          usableQuantity: 7,
          rejectedQuantity: 3,
        },
        {
          category: foodCategory,
          declaredQuantity: 5,
          usableQuantity: 3,
          rejectedQuantity: 2,
        },
      ],
    });

    await expectFailure(
      () =>
        collectionRepository.saveVerificationAndIntake(
          batchId,
          "COLLECTED",
          retryVerification,
          "PARTIALLY_VERIFIED",
          [
            {
              locationId,
              category: clothesCategory,
              quantity: 7,
            },
            {
              locationId,
              category: foodCategory,
              quantity: 3,
            },
          ],
          conflictingFingerprint
        ),
      "Conflicting verification retry is rejected."
    );

    assert(
      (await getAvailableQuantity(clothesCategory)) === 8 &&
        (await getAvailableQuantity(foodCategory)) === 3,
      "Conflicting retry did not change inventory."
    );

    // ---------------------------------------------------------
    // TEST 6: Batch in the wrong state.
    // ---------------------------------------------------------

    await seedBatch(
      createBatch(rollbackBatchId, "ASSIGNED")
    );

    const invalidResult =
      await collectionRepository.saveVerificationAndIntake(
        rollbackBatchId,
        "COLLECTED",
        {
          ...verification,
          batchId: rollbackBatchId,
        },
        "VERIFIED",
        [
          {
            locationId,
            category: rollbackCategory,
            quantity: 5,
          },
        ],
        `rollback-${testSuffix}`
      );

    assert(
      invalidResult === null,
      "Verification rejected when batch is not COLLECTED."
    );

    assert(
      (await getAvailableQuantity(rollbackCategory)) === 0,
      "Invalid batch state did not add inventory."
    );

    // ---------------------------------------------------------
    // TEST 7: Concurrent identical verification requests.
    // ---------------------------------------------------------

    await seedBatch(
      createBatch(concurrentBatchId, "COLLECTED")
    );

    const concurrentVerification: BatchVerification = {
      batchId: concurrentBatchId,
      volunteerId,
      items: [
        {
          category: concurrentCategory,
          declaredQuantity: 12,
          usableQuantity: 12,
          rejectedQuantity: 0,
        },
      ],
      verifiedAt: new Date().toISOString(),
    };

    const concurrentAllocations: InventoryIntakeAllocation[] = [
      {
        locationId,
        category: concurrentCategory,
        quantity: 12,
      },
    ];

    const concurrentFingerprint = JSON.stringify({
      batchId: concurrentBatchId,
      volunteerId,
      items: [
        {
          category: concurrentCategory,
          declaredQuantity: 12,
          usableQuantity: 12,
          rejectedQuantity: 0,
        },
      ],
      discrepancyNotes: null,
    });

    const identicalResults = await Promise.all([
      collectionRepository.saveVerificationAndIntake(
        concurrentBatchId,
        "COLLECTED",
        concurrentVerification,
        "VERIFIED",
        concurrentAllocations,
        concurrentFingerprint
      ),
      collectionRepository.saveVerificationAndIntake(
        concurrentBatchId,
        "COLLECTED",
        concurrentVerification,
        "VERIFIED",
        concurrentAllocations,
        concurrentFingerprint
      ),
    ]);

    assert(
      identicalResults.every(
        (item) => item?.status === "VERIFIED"
      ),
      "Both concurrent identical verification requests succeeded."
    );

    assert(
      (await getAvailableQuantity(concurrentCategory)) === 12,
      "Concurrent identical requests added inventory only once."
    );

    // ---------------------------------------------------------
    // TEST 8: Concurrent conflicting verification requests.
    // ---------------------------------------------------------

    await seedBatch(
      createBatch(conflictBatchId, "COLLECTED")
    );

    const conflictVerificationA: BatchVerification = {
      batchId: conflictBatchId,
      volunteerId,
      items: [
        {
          category: conflictCategoryA,
          declaredQuantity: 13,
          usableQuantity: 13,
          rejectedQuantity: 0,
        },
      ],
      verifiedAt: new Date().toISOString(),
    };

    const conflictVerificationB: BatchVerification = {
      batchId: conflictBatchId,
      volunteerId,
      items: [
        {
          category: conflictCategoryB,
          declaredQuantity: 17,
          usableQuantity: 17,
          rejectedQuantity: 0,
        },
      ],
      verifiedAt: new Date().toISOString(),
    };

    const conflictAllocationsA: InventoryIntakeAllocation[] = [
      {
        locationId,
        category: conflictCategoryA,
        quantity: 13,
      },
    ];

    const conflictAllocationsB: InventoryIntakeAllocation[] = [
      {
        locationId,
        category: conflictCategoryB,
        quantity: 17,
      },
    ];

    const conflictFingerprintA = JSON.stringify({
      batchId: conflictBatchId,
      volunteerId,
      items: [
        {
          category: conflictCategoryA,
          declaredQuantity: 13,
          usableQuantity: 13,
          rejectedQuantity: 0,
        },
      ],
      discrepancyNotes: null,
    });

    const conflictFingerprintB = JSON.stringify({
      batchId: conflictBatchId,
      volunteerId,
      items: [
        {
          category: conflictCategoryB,
          declaredQuantity: 17,
          usableQuantity: 17,
          rejectedQuantity: 0,
        },
      ],
      discrepancyNotes: null,
    });

    const conflictingResults = await Promise.allSettled([
      collectionRepository.saveVerificationAndIntake(
        conflictBatchId,
        "COLLECTED",
        conflictVerificationA,
        "VERIFIED",
        conflictAllocationsA,
        conflictFingerprintA
      ),
      collectionRepository.saveVerificationAndIntake(
        conflictBatchId,
        "COLLECTED",
        conflictVerificationB,
        "VERIFIED",
        conflictAllocationsB,
        conflictFingerprintB
      ),
    ]);

    const successfulConflicts = conflictingResults.filter(
      (item) => item.status === "fulfilled"
    );

    const rejectedConflicts = conflictingResults.filter(
      (item) => item.status === "rejected"
    );

    assert(
      successfulConflicts.length === 1 &&
        rejectedConflicts.length === 1,
      "Exactly one concurrent conflicting verification succeeded."
    );

    const quantityA =
      await getAvailableQuantity(conflictCategoryA);

    const quantityB =
      await getAvailableQuantity(conflictCategoryB);

    const exactlyOneCategoryReceivedStock =
      (quantityA === 13 && quantityB === 0) ||
      (quantityA === 0 && quantityB === 17);

    assert(
      exactlyOneCategoryReceivedStock,
      "Losing transaction left no partial inventory update."
    );

    console.log(
      "\nAll DynamoDB collection intake integration tests passed."
    );
  } finally {
    await cleanup();
  }
}

void runTests().catch((error) => {
  console.error(
    "\nDynamoDB collection intake integration tests failed:",
    error
  );

  process.exitCode = 1;
});
