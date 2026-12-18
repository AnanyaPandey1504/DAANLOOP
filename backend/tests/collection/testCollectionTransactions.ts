import { randomUUID } from "node:crypto";
import {
  DeleteCommand,
  GetCommand,
  PutCommand,
} from "@aws-sdk/lib-dynamodb";

import { dynamoDBDocumentClient } from "../../src/config/dynamodb";
import { donationTable } from "../../src/modules/donations/donation.repository";
import { DynamoDBCollectionRepository } from "../../src/repositories/dynamodbCollectionRepository";
import type { CollectionBatch } from "../../src/types/collection.types";

const COLLECTION_TABLE =
  process.env.COLLECTION_TABLE_NAME || "DaanLoopCollections";
const DONATION_TABLE = donationTable();

const repository = new DynamoDBCollectionRepository();
const createdDonationIds: string[] = [];
const createdBatchIds: string[] = [];
let passed = 0;
let failed = 0;

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function makeBatch(
  donationIds: string[],
  locationId = "TEST-LOCATION-A",
): CollectionBatch {
  const batchId = `TEST-BATCH-${randomUUID()}`;
  createdBatchIds.push(batchId);

  const now = new Date().toISOString();
  return {
    batchId,
    locationId,
    donationIds,
    status: "CREATED",
    createdAt: now,
    updatedAt: now,
  };
}

async function seedDonation(
  overrides: Partial<{
    donationId: string;
    locationId: string;
    status: string;
    collectionBatchId: string;
  }> = {},
): Promise<string> {
  const donationId = overrides.donationId ?? `TEST-DONATION-${randomUUID()}`;
  createdDonationIds.push(donationId);

  const item: Record<string, unknown> = {
    donationId,
    locationId: overrides.locationId ?? "TEST-LOCATION-A",
    locationName: "DaanLoop transaction test location",
    declaredItems: [{ category: "CLOTHES", quantity: 5 }],
    status: overrides.status ?? "PENDING_COLLECTION",
    createdAt: new Date().toISOString(),
  };

  if (overrides.collectionBatchId) {
    item.collectionBatchId = overrides.collectionBatchId;
  }

  await dynamoDBDocumentClient.send(
    new PutCommand({
      TableName: DONATION_TABLE,
      Item: item,
      ConditionExpression: "attribute_not_exists(donationId)",
    }),
  );

  return donationId;
}

async function getDonation(donationId: string) {
  const result = await dynamoDBDocumentClient.send(
    new GetCommand({
      TableName: DONATION_TABLE,
      Key: { donationId },
      ConsistentRead: true,
    }),
  );
  return result.Item as Record<string, unknown> | undefined;
}

async function runTest(name: string, test: () => Promise<void>) {
  try {
    await test();
    passed += 1;
    console.log(`PASS: ${name}`);
  } catch (error) {
    failed += 1;
    console.error(`FAIL: ${name}`);
    console.error(error);
  }
}

async function cleanup() {
  for (const batchId of createdBatchIds) {
    await dynamoDBDocumentClient.send(
      new DeleteCommand({
        TableName: COLLECTION_TABLE,
        Key: { PK: `BATCH#${batchId}`, SK: "METADATA" },
      }),
    );
  }

  for (const donationId of createdDonationIds) {
    await dynamoDBDocumentClient.send(
      new DeleteCommand({
        TableName: DONATION_TABLE,
        Key: { donationId },
      }),
    );
  }
}

async function main() {
  console.log("Starting collection transaction integration tests...");
  console.log(`Collection table: ${COLLECTION_TABLE}`);
  console.log(`Donation table: ${DONATION_TABLE}`);

  try {
    await runTest("successful batch creation claims every donation", async () => {
      const donationA = await seedDonation();
      const donationB = await seedDonation();
      const batch = makeBatch([donationA, donationB]);

      await repository.createBatch(batch);

      const [savedBatch, savedDonationA, savedDonationB] = await Promise.all([
        repository.getBatch(batch.batchId),
        getDonation(donationA),
        getDonation(donationB),
      ]);

      assert(savedBatch?.batchId === batch.batchId, "Batch was not persisted");
      assert(
        savedDonationA?.collectionBatchId === batch.batchId,
        "First donation was not claimed",
      );
      assert(
        savedDonationB?.collectionBatchId === batch.batchId,
        "Second donation was not claimed",
      );
    });

    await runTest("already-claimed donation rolls back the entire batch", async () => {
      const donationA = await seedDonation();
      const donationB = await seedDonation({ collectionBatchId: "EXISTING-BATCH" });
      const batch = makeBatch([donationA, donationB]);

      let rejected = false;
      try {
        await repository.createBatch(batch);
      } catch {
        rejected = true;
      }

      assert(rejected, "Batch creation should fail when a donation is already claimed");
      const [savedBatch, savedDonationA] = await Promise.all([
        repository.getBatch(batch.batchId),
        getDonation(donationA),
      ]);

      assert(savedBatch === null, "Failed transaction left an orphaned batch");
      assert(
        savedDonationA?.collectionBatchId === undefined,
        "Failed transaction partially claimed another donation",
      );
    });

    await runTest("location mismatch rolls back the entire batch", async () => {
      const donationA = await seedDonation();
      const donationB = await seedDonation({ locationId: "TEST-LOCATION-B" });
      const batch = makeBatch([donationA, donationB], "TEST-LOCATION-A");

      let rejected = false;
      try {
        await repository.createBatch(batch);
      } catch {
        rejected = true;
      }

      assert(rejected, "Batch creation should reject a donation from another location");
      const [savedBatch, savedDonationA] = await Promise.all([
        repository.getBatch(batch.batchId),
        getDonation(donationA),
      ]);

      assert(savedBatch === null, "Location mismatch left an orphaned batch");
      assert(
        savedDonationA?.collectionBatchId === undefined,
        "Location mismatch partially claimed another donation",
      );
    });

    await runTest("concurrent batches cannot claim the same donation", async () => {
      const donationId = await seedDonation();
      const batchA = makeBatch([donationId]);
      const batchB = makeBatch([donationId]);

      const results = await Promise.allSettled([
        repository.createBatch(batchA),
        repository.createBatch(batchB),
      ]);

      const successes = results.filter((result) => result.status === "fulfilled");
      const rejections = results.filter((result) => result.status === "rejected");

      assert(successes.length === 1, `Expected one winner, got ${successes.length}`);
      assert(rejections.length === 1, `Expected one rejected attempt, got ${rejections.length}`);

      const savedDonation = await getDonation(donationId);
      const winningBatchId = savedDonation?.collectionBatchId;
      assert(
        winningBatchId === batchA.batchId || winningBatchId === batchB.batchId,
        "Donation does not point to either competing batch",
      );

      const [savedBatchA, savedBatchB] = await Promise.all([
        repository.getBatch(batchA.batchId),
        repository.getBatch(batchB.batchId),
      ]);

      assert(
        Number(savedBatchA !== null) + Number(savedBatchB !== null) === 1,
        "Expected exactly one batch to be persisted",
      );
    });
  } finally {
    await cleanup();
  }

  console.log("----------------------------------------");
  console.log(`Passed: ${passed}`);
  console.log(`Failed: ${failed}`);
  console.log("----------------------------------------");

  if (failed > 0) {
    process.exitCode = 1;
    console.error("Collection transaction integration tests failed.");
    return;
  }

  console.log("All collection transaction integration tests passed.");
}

main().catch(async (error) => {
  console.error("Collection transaction test runner failed:", error);
  try {
    await cleanup();
  } catch (cleanupError) {
    console.error("Test cleanup also failed:", cleanupError);
  }
  process.exitCode = 1;
});
