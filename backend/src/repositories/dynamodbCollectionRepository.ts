
import {
  GetCommand,
  PutCommand,
  QueryCommand,
  UpdateCommand,
  TransactWriteCommand,
} from "@aws-sdk/lib-dynamodb";

import type { TransactWriteCommandInput } from "@aws-sdk/lib-dynamodb";

import { dynamoDBDocumentClient } from "../config/dynamodb";
import { donationTable } from "../modules/donations/donation.repository";

import type {
  CollectionBatch,
  CollectionBatchStatus,
  BatchVerification,
} from "../types/collection.types";

import type {
  CollectionRepository,
  InventoryIntakeAllocation,
} from "./collectionRepository";

const TABLE_NAME =
  process.env.COLLECTION_TABLE_NAME || "DaanLoopCollections";

const INVENTORY_TABLE_NAME =
  process.env.INVENTORY_TABLE_NAME || "DaanLoopInventory";

const VOLUNTEER_INDEX = "GSI1";
const STATUS_INDEX = "GSI2";

const MAX_DONATIONS_PER_BATCH = 99;
const MAX_TRANSACTION_ITEMS = 100;

type TransactionItems = NonNullable<
  TransactWriteCommandInput["TransactItems"]
>;

type StoredCollectionBatch = CollectionBatch & {
  PK: string;
  SK: string;
  GSI1PK?: string;
  GSI1SK?: string;
  GSI2PK: string;
  GSI2SK: string;
};

interface VerificationIntakeMarker {
  PK: string;
  SK: string;
  recordType: "VERIFICATION_INTAKE";
  batchId: string;
  fingerprint: string;
  createdAt: string;
}

function batchKeys(batchId: string) {
  return {
    PK: `BATCH#${batchId}`,
    SK: "METADATA",
  };
}

function statusIndexKeys(
  status: CollectionBatchStatus,
  createdAt: string,
  batchId: string
) {
  return {
    GSI2PK: `STATUS#${status}`,
    GSI2SK: `${createdAt}#${batchId}`,
  };
}

function volunteerIndexKeys(
  volunteerId: string,
  createdAt: string,
  batchId: string
) {
  return {
    GSI1PK: `VOLUNTEER#${volunteerId}`,
    GSI1SK: `${createdAt}#${batchId}`,
  };
}

function verificationMarkerKeys(batchId: string) {
  return {
    PK: `VERIFICATION#${batchId}`,
    SK: "INTAKE",
  };
}

function inventoryKeys(
  locationId: string,
  category: string
) {
  return {
    PK: locationId,
    SK: `${category}#AVAILABLE`,
  };
}

function toCollectionBatch(
  item: Record<string, unknown>
): CollectionBatch {
  const {
    PK,
    SK,
    GSI1PK,
    GSI1SK,
    GSI2PK,
    GSI2SK,
    ...batch
  } = item;

  return batch as unknown as CollectionBatch;
}

function isConditionalFailure(error: unknown): boolean {
  if (typeof error !== "object" || error === null) {
    return false;
  }

  return (
    "name" in error &&
    (
      error.name === "ConditionalCheckFailedException" ||
      error.name === "TransactionCanceledException"
    )
  );
}

function normalizeInventoryIncrements(
  allocations: InventoryIntakeAllocation[]
): InventoryIntakeAllocation[] {
  if (!Array.isArray(allocations)) {
    throw new Error("Inventory increments must be an array");
  }

  const combined = new Map<string, InventoryIntakeAllocation>();

  for (const allocation of allocations) {
    if (
      !allocation ||
      typeof allocation.locationId !== "string" ||
      typeof allocation.category !== "string"
    ) {
      throw new Error("Invalid inventory intake allocation");
    }

    const locationId = allocation.locationId.trim();
    const category = allocation.category.trim();
    const quantity = allocation.quantity;

    if (!locationId || !category) {
      throw new Error(
        "Inventory location and category are required"
      );
    }

    if (
      !Number.isSafeInteger(quantity) ||
      quantity <= 0
    ) {
      throw new Error(
        "Inventory intake quantity must be a positive safe integer"
      );
    }

    const key = JSON.stringify([locationId, category]);
    const existing = combined.get(key);

    if (existing) {
      const total = existing.quantity + quantity;

      if (!Number.isSafeInteger(total)) {
        throw new Error(
          "Combined inventory quantity exceeds the safe integer limit"
        );
      }

      existing.quantity = total;
    } else {
      combined.set(key, {
        locationId,
        category,
        quantity,
      });
    }
  }

  return [...combined.values()].sort((a, b) => {
    const locationComparison =
      a.locationId.localeCompare(b.locationId);

    return locationComparison !== 0
      ? locationComparison
      : a.category.localeCompare(b.category);
  });
}

function buildAvailableInventoryUpdate(
  allocation: InventoryIntakeAllocation,
  updatedAt: string
): TransactionItems[number] {
  return {
    Update: {
      TableName: INVENTORY_TABLE_NAME,
      Key: inventoryKeys(
        allocation.locationId,
        allocation.category
      ),

      UpdateExpression:
        "SET #quantity = if_not_exists(#quantity, :zero) + :quantity, #version = if_not_exists(#version, :zero) + :one, #updatedAt = :updatedAt, #locationId = :locationId, #category = :category, #status = :status, GSI1PK = :status, GSI1SK = :gsi1sk",

      ExpressionAttributeNames: {
        "#quantity": "quantity",
        "#version": "version",
        "#updatedAt": "updatedAt",
        "#locationId": "locationId",
        "#category": "category",
        "#status": "status",
      },

      ExpressionAttributeValues: {
        ":zero": 0,
        ":quantity": allocation.quantity,
        ":one": 1,
        ":updatedAt": updatedAt,
        ":locationId": allocation.locationId,
        ":category": allocation.category,
        ":status": "AVAILABLE",
        ":gsi1sk":
          `${allocation.category}#${allocation.locationId}`,
      },
    },
  };
}

export class DynamoDBCollectionRepository
  implements CollectionRepository
{
  async getBatch(
    batchId: string
  ): Promise<CollectionBatch | null> {
    const result = await dynamoDBDocumentClient.send(
      new GetCommand({
        TableName: TABLE_NAME,
        Key: batchKeys(batchId),
        ConsistentRead: true,
      })
    );

    if (!result.Item) {
      return null;
    }

    return toCollectionBatch(
      result.Item as Record<string, unknown>
    );
  }

  /**
   * Atomically claims donations and creates their collection batch.
   */
  async createBatch(
    batch: CollectionBatch
  ): Promise<void> {
    const uniqueDonationIds = [...new Set(batch.donationIds)];

    if (
      uniqueDonationIds.length === 0 ||
      uniqueDonationIds.length !== batch.donationIds.length
    ) {
      throw new Error(
        "A batch must contain unique donation IDs"
      );
    }

    if (
      uniqueDonationIds.length > MAX_DONATIONS_PER_BATCH
    ) {
      throw new Error(
        `A collection batch cannot contain more than ${MAX_DONATIONS_PER_BATCH} donations`
      );
    }

    if (batch.status !== "CREATED") {
      throw new Error(
        "A new collection batch must have CREATED status"
      );
    }

    const item: StoredCollectionBatch = {
      ...batch,
      ...batchKeys(batch.batchId),
      ...statusIndexKeys(
        batch.status,
        batch.createdAt,
        batch.batchId
      ),
    };

    const donationTableName = donationTable();

    const donationClaimOperations: TransactionItems =
      uniqueDonationIds.map((donationId) => ({
        Update: {
          TableName: donationTableName,
          Key: {
            donationId,
          },
          UpdateExpression:
            "SET collectionBatchId = :batchId",
          ConditionExpression:
            "#status = :pending AND locationId = :locationId AND attribute_not_exists(collectionBatchId)",
          ExpressionAttributeNames: {
            "#status": "status",
          },
          ExpressionAttributeValues: {
            ":pending": "PENDING_COLLECTION",
            ":locationId": batch.locationId,
            ":batchId": batch.batchId,
          },
        },
      }));

    try {
      await dynamoDBDocumentClient.send(
        new TransactWriteCommand({
          TransactItems: [
            ...donationClaimOperations,
            {
              Put: {
                TableName: TABLE_NAME,
                Item: item,
                ConditionExpression:
                  "attribute_not_exists(PK) AND attribute_not_exists(SK)",
              },
            },
          ],
        })
      );
    } catch (error) {
      if (isConditionalFailure(error)) {
        throw new Error(
          "One or more donations are no longer available for collection. They may already belong to another batch."
        );
      }

      throw error;
    }
  }

  async updateBatchStatus(
    batchId: string,
    expectedStatus: CollectionBatchStatus,
    newStatus: CollectionBatchStatus
  ): Promise<CollectionBatch | null> {
    const existing = await this.getBatch(batchId);

    if (!existing || existing.status !== expectedStatus) {
      return null;
    }

    const updatedAt = new Date().toISOString();

    try {
      const result = await dynamoDBDocumentClient.send(
        new UpdateCommand({
          TableName: TABLE_NAME,
          Key: batchKeys(batchId),

          UpdateExpression:
            "SET #status = :newStatus, #updatedAt = :updatedAt, GSI2PK = :gsi2pk, GSI2SK = :gsi2sk",

          ConditionExpression:
            "#status = :expectedStatus",

          ExpressionAttributeNames: {
            "#status": "status",
            "#updatedAt": "updatedAt",
          },

          ExpressionAttributeValues: {
            ":expectedStatus": expectedStatus,
            ":newStatus": newStatus,
            ":updatedAt": updatedAt,
            ":gsi2pk": `STATUS#${newStatus}`,
            ":gsi2sk": `${existing.createdAt}#${batchId}`,
          },

          ReturnValues: "ALL_NEW",
        })
      );

      return result.Attributes
        ? toCollectionBatch(
            result.Attributes as Record<string, unknown>
          )
        : null;
    } catch (error) {
      if (isConditionalFailure(error)) {
        return null;
      }

      throw error;
    }
  }

  async assignVolunteer(
    batchId: string,
    volunteerId: string
  ): Promise<CollectionBatch | null> {
    const existing = await this.getBatch(batchId);

    if (!existing || existing.status !== "CREATED") {
      return null;
    }

    const updatedAt = new Date().toISOString();

    try {
      const result = await dynamoDBDocumentClient.send(
        new UpdateCommand({
          TableName: TABLE_NAME,
          Key: batchKeys(batchId),

          UpdateExpression:
            "SET assignedVolunteerId = :volunteerId, #status = :assigned, #updatedAt = :updatedAt, GSI1PK = :gsi1pk, GSI1SK = :gsi1sk, GSI2PK = :gsi2pk, GSI2SK = :gsi2sk",

          ConditionExpression:
            "#status = :created",

          ExpressionAttributeNames: {
            "#status": "status",
            "#updatedAt": "updatedAt",
          },

          ExpressionAttributeValues: {
            ":created": "CREATED",
            ":assigned": "ASSIGNED",
            ":volunteerId": volunteerId,
            ":updatedAt": updatedAt,
            ":gsi1pk": `VOLUNTEER#${volunteerId}`,
            ":gsi1sk": `${existing.createdAt}#${batchId}`,
            ":gsi2pk": "STATUS#ASSIGNED",
            ":gsi2sk": `${existing.createdAt}#${batchId}`,
          },

          ReturnValues: "ALL_NEW",
        })
      );

      return result.Attributes
        ? toCollectionBatch(
            result.Attributes as Record<string, unknown>
          )
        : null;
    } catch (error) {
      if (isConditionalFailure(error)) {
        return null;
      }

      throw error;
    }
  }

  /**
   * Atomically releases donation claims and cancels a CREATED or ASSIGNED batch.
   * If any donation no longer belongs to this batch, the whole transaction fails.
   */
  async cancelBatch(
    batchId: string
  ): Promise<CollectionBatch | null> {
    const normalizedBatchId = batchId.trim();

    if (!normalizedBatchId) {
      throw new Error("Batch ID is required");
    }

    const existingBatch = await this.getBatch(normalizedBatchId);

    if (
      !existingBatch ||
      (existingBatch.status !== "CREATED" &&
        existingBatch.status !== "ASSIGNED")
    ) {
      return null;
    }

    const uniqueDonationIds = [...new Set(existingBatch.donationIds)];

    if (
      uniqueDonationIds.length === 0 ||
      uniqueDonationIds.length !== existingBatch.donationIds.length
    ) {
      throw new Error(
        "Cannot cancel a batch with missing or duplicate donation IDs"
      );
    }

    if (uniqueDonationIds.length > MAX_DONATIONS_PER_BATCH) {
      throw new Error(
        `A collection batch cannot contain more than ${MAX_DONATIONS_PER_BATCH} donations`
      );
    }

    const updatedAt = new Date().toISOString();
    const donationTableName = donationTable();

    const transactionItems: TransactionItems =
      uniqueDonationIds.map((donationId) => ({
        Update: {
          TableName: donationTableName,
          Key: { donationId },
          UpdateExpression: "REMOVE collectionBatchId",
          ConditionExpression:
            "#status = :pending AND collectionBatchId = :batchId",
          ExpressionAttributeNames: {
            "#status": "status",
          },
          ExpressionAttributeValues: {
            ":pending": "PENDING_COLLECTION",
            ":batchId": normalizedBatchId,
          },
        },
      }));

    transactionItems.push({
      Update: {
        TableName: TABLE_NAME,
        Key: batchKeys(normalizedBatchId),
        UpdateExpression:
          "SET #status = :cancelled, #updatedAt = :updatedAt, GSI2PK = :gsi2pk, GSI2SK = :gsi2sk REMOVE GSI1PK, GSI1SK",
        ConditionExpression: "#status = :expectedStatus",
        ExpressionAttributeNames: {
          "#status": "status",
          "#updatedAt": "updatedAt",
        },
        ExpressionAttributeValues: {
          ":expectedStatus": existingBatch.status,
          ":cancelled": "CANCELLED",
          ":updatedAt": updatedAt,
          ":gsi2pk": "STATUS#CANCELLED",
          ":gsi2sk": `${existingBatch.createdAt}#${normalizedBatchId}`,
        },
      },
    });

    try {
      await dynamoDBDocumentClient.send(
        new TransactWriteCommand({
          TransactItems: transactionItems,
        })
      );

      return this.getBatch(normalizedBatchId);
    } catch (error) {
      if (isConditionalFailure(error)) {
        // A concurrent cancellation/state change or a changed donation
        // claim prevented the transaction. No partial updates were applied.
        return null;
      }

      throw error;
    }
  }

  async saveVerification(
    batchId: string,
    expectedStatus: CollectionBatchStatus,
    verification: BatchVerification,
    newStatus: CollectionBatchStatus
  ): Promise<CollectionBatch | null> {
    const existing = await this.getBatch(batchId);

    if (!existing || existing.status !== expectedStatus) {
      return null;
    }

    const updatedAt = new Date().toISOString();

    try {
      const result = await dynamoDBDocumentClient.send(
        new UpdateCommand({
          TableName: TABLE_NAME,
          Key: batchKeys(batchId),

          UpdateExpression:
            "SET verification = :verification, #status = :newStatus, #updatedAt = :updatedAt, GSI2PK = :gsi2pk, GSI2SK = :gsi2sk",

          ConditionExpression:
            "#status = :expectedStatus",

          ExpressionAttributeNames: {
            "#status": "status",
            "#updatedAt": "updatedAt",
          },

          ExpressionAttributeValues: {
            ":expectedStatus": expectedStatus,
            ":newStatus": newStatus,
            ":verification": verification,
            ":updatedAt": updatedAt,
            ":gsi2pk": `STATUS#${newStatus}`,
            ":gsi2sk": `${existing.createdAt}#${batchId}`,
          },

          ReturnValues: "ALL_NEW",
        })
      );

      return result.Attributes
        ? toCollectionBatch(
            result.Attributes as Record<string, unknown>
          )
        : null;
    } catch (error) {
      if (isConditionalFailure(error)) {
        return null;
      }

      throw error;
    }
  }

  /**
   * Atomically saves verification and adds usable quantities
   * to AVAILABLE inventory.
   *
   * A marker prevents duplicate inventory intake on retries.
   */
  async saveVerificationAndIntake(
    batchId: string,
    expectedStatus: CollectionBatchStatus,
    verification: BatchVerification,
    newStatus: CollectionBatchStatus,
    inventoryIncrements: InventoryIntakeAllocation[],
    intakeFingerprint: string
  ): Promise<CollectionBatch | null> {
    const normalizedBatchId = batchId.trim();
    const normalizedFingerprint = intakeFingerprint.trim();

    if (!normalizedBatchId || !normalizedFingerprint) {
      throw new Error(
        "Batch ID and intake fingerprint are required"
      );
    }

    if (verification.batchId !== normalizedBatchId) {
      throw new Error(
        "Verification batch ID does not match the requested batch"
      );
    }

    const normalizedIncrements =
      normalizeInventoryIncrements(inventoryIncrements);

    const markerKeys = verificationMarkerKeys(
      normalizedBatchId
    );

    const existingMarker =
      await this.getVerificationMarker(normalizedBatchId);

    if (existingMarker) {
      this.validateExistingVerificationMarker(
        existingMarker,
        normalizedFingerprint
      );

      return this.getBatch(normalizedBatchId);
    }

    const existingBatch =
      await this.getBatch(normalizedBatchId);

    if (
      !existingBatch ||
      existingBatch.status !== expectedStatus
    ) {
      return null;
    }

    for (const allocation of normalizedIncrements) {
      if (allocation.locationId !== existingBatch.locationId) {
        throw new Error(
          "Inventory intake location must match the collection batch location"
        );
      }
    }

    const transactionItemCount =
      normalizedIncrements.length + 2;

    if (transactionItemCount > MAX_TRANSACTION_ITEMS) {
      throw new Error(
        "Verification intake exceeds DynamoDB's transaction item limit"
      );
    }

    const updatedAt = new Date().toISOString();

    const transactionItems: TransactionItems =
      normalizedIncrements.map((allocation) =>
        buildAvailableInventoryUpdate(
          allocation,
          updatedAt
        )
      );

    transactionItems.push({
      Update: {
        TableName: TABLE_NAME,
        Key: batchKeys(normalizedBatchId),

        UpdateExpression:
          "SET verification = :verification, #status = :newStatus, #updatedAt = :updatedAt, GSI2PK = :gsi2pk, GSI2SK = :gsi2sk",

        ConditionExpression:
          "#status = :expectedStatus",

        ExpressionAttributeNames: {
          "#status": "status",
          "#updatedAt": "updatedAt",
        },

        ExpressionAttributeValues: {
          ":expectedStatus": expectedStatus,
          ":newStatus": newStatus,
          ":verification": verification,
          ":updatedAt": updatedAt,
          ":gsi2pk": `STATUS#${newStatus}`,
          ":gsi2sk":
            `${existingBatch.createdAt}#${normalizedBatchId}`,
        },
      },
    });

    const marker: VerificationIntakeMarker = {
      ...markerKeys,
      recordType: "VERIFICATION_INTAKE",
      batchId: normalizedBatchId,
      fingerprint: normalizedFingerprint,
      createdAt: updatedAt,
    };

    transactionItems.push({
      Put: {
        TableName: TABLE_NAME,
        Item: marker,
        ConditionExpression:
          "attribute_not_exists(PK) AND attribute_not_exists(SK)",
      },
    });

    try {
      await dynamoDBDocumentClient.send(
        new TransactWriteCommand({
          TransactItems: transactionItems,
        })
      );

      return this.getBatch(normalizedBatchId);
    } catch (error) {
      // A concurrent identical request may have committed first.
      const concurrentMarker =
        await this.getVerificationMarker(normalizedBatchId);

      if (concurrentMarker) {
        this.validateExistingVerificationMarker(
          concurrentMarker,
          normalizedFingerprint
        );

        return this.getBatch(normalizedBatchId);
      }

      const latestBatch =
        await this.getBatch(normalizedBatchId);

      if (
        isConditionalFailure(error) &&
        (
          !latestBatch ||
          latestBatch.status !== expectedStatus
        )
      ) {
        return null;
      }

      throw error;
    }
  }

  private async getVerificationMarker(
    batchId: string
  ): Promise<VerificationIntakeMarker | null> {
    const result = await dynamoDBDocumentClient.send(
      new GetCommand({
        TableName: TABLE_NAME,
        Key: verificationMarkerKeys(batchId),
        ConsistentRead: true,
      })
    );

    if (!result.Item) {
      return null;
    }

    return result.Item as VerificationIntakeMarker;
  }

  private validateExistingVerificationMarker(
    marker: VerificationIntakeMarker,
    fingerprint: string
  ): void {
    if (marker.fingerprint !== fingerprint) {
      throw new Error(
        "This collection batch has already been verified with different data"
      );
    }
  }

  async getBatchesByVolunteer(
    volunteerId: string
  ): Promise<CollectionBatch[]> {
    const batches: CollectionBatch[] = [];
    let lastEvaluatedKey: Record<string, unknown> | undefined;

    do {
      const result = await dynamoDBDocumentClient.send(
        new QueryCommand({
          TableName: TABLE_NAME,
          IndexName: VOLUNTEER_INDEX,
          KeyConditionExpression: "GSI1PK = :volunteer",
          ExpressionAttributeValues: {
            ":volunteer": `VOLUNTEER#${volunteerId}`,
          },
          ExclusiveStartKey: lastEvaluatedKey,
        })
      );

      for (const item of result.Items ?? []) {
        batches.push(
          toCollectionBatch(
            item as Record<string, unknown>
          )
        );
      }

      lastEvaluatedKey = result.LastEvaluatedKey;
    } while (lastEvaluatedKey);

    return batches;
  }

  async getBatchesByStatus(
    status: CollectionBatchStatus
  ): Promise<CollectionBatch[]> {
    const batches: CollectionBatch[] = [];
    let lastEvaluatedKey: Record<string, unknown> | undefined;

    do {
      const result = await dynamoDBDocumentClient.send(
        new QueryCommand({
          TableName: TABLE_NAME,
          IndexName: STATUS_INDEX,
          KeyConditionExpression: "GSI2PK = :status",
          ExpressionAttributeValues: {
            ":status": `STATUS#${status}`,
          },
          ExclusiveStartKey: lastEvaluatedKey,
        })
      );

      for (const item of result.Items ?? []) {
        batches.push(
          toCollectionBatch(
            item as Record<string, unknown>
          )
        );
      }

      lastEvaluatedKey = result.LastEvaluatedKey;
    } while (lastEvaluatedKey);

    return batches;
  }
}
