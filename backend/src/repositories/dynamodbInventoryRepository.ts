
import {
  GetCommand,
  PutCommand,
  QueryCommand,
  ScanCommand,
  TransactWriteCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";

import { dynamoDBDocumentClient } from "../config/dynamodb";

import {
  InventoryValidationError,
  InsufficientStockError,
  ReservationConflictError,
  ReservationTransactionConflictError,
} from "../errors/inventoryErrors";

import type {
  InventoryStatus,
  StockAllocation,
} from "../types/inventory.types";

import type {
  InventoryRecord,
  InventoryRepository,
  InventorySummary,
  StockReservationRecord,
} from "./inventoryRepository";

const TABLE_NAME =
  process.env.INVENTORY_TABLE_NAME || "DaanLoopInventory";

const RESERVATION_SK = "RESERVATION";
const MAX_TRANSACTION_ALLOCATIONS = 49;

function inventoryKeys(
  locationId: string,
  category: string,
  status: InventoryStatus
) {
  return {
    PK: locationId,
    SK: `${category}#${status}`,
  };
}

function reservationKeys(requestId: string) {
  return {
    PK: `REQUEST#${requestId}`,
    SK: RESERVATION_SK,
  };
}

function isConditionalFailure(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    (error.name === "ConditionalCheckFailedException" ||
      error.name === "TransactionCanceledException")
  );
}

export class DynamoDBInventoryRepository
  implements InventoryRepository
{
  async getInventory(filters?: {
    locationId?: string;
    category?: string;
    status?: InventoryStatus;
  }): Promise<InventoryRecord[]> {
    let records: InventoryRecord[];

    if (filters?.locationId) {
      const result = await dynamoDBDocumentClient.send(
        new QueryCommand({
          TableName: TABLE_NAME,
          KeyConditionExpression: "PK = :pk",
          ExpressionAttributeValues: {
            ":pk": filters.locationId,
          },
        })
      );

      records = (result.Items ?? []) as InventoryRecord[];
    } else if (filters?.status) {
      const result = await dynamoDBDocumentClient.send(
        new QueryCommand({
          TableName: TABLE_NAME,
          IndexName: "GSI1",
          KeyConditionExpression: "GSI1PK = :status",
          ExpressionAttributeValues: {
            ":status": filters.status,
          },
        })
      );

      records = (result.Items ?? []) as InventoryRecord[];
    } else {
      const result = await dynamoDBDocumentClient.send(
        new ScanCommand({
          TableName: TABLE_NAME,
        })
      );

      records = (result.Items ?? []) as InventoryRecord[];
    }

    return records.filter((record) => {
      if (
        filters?.category &&
        record.category !== filters.category
      ) {
        return false;
      }

      if (
        filters?.status &&
        record.status !== filters.status
      ) {
        return false;
      }

      return (
        record.PK !== undefined &&
        !String(record.PK).startsWith("REQUEST#")
      );
    });
  }

  async getInventoryItem(
    locationId: string,
    category: string,
    status: InventoryStatus
  ): Promise<InventoryRecord | null> {
    const result = await dynamoDBDocumentClient.send(
      new GetCommand({
        TableName: TABLE_NAME,
        Key: inventoryKeys(locationId, category, status),
        ConsistentRead: true,
      })
    );

    return (result.Item as InventoryRecord | undefined) ?? null;
  }

  async getInventorySummary(
    locationId?: string
  ): Promise<InventorySummary> {
    const records = await this.getInventory({ locationId });

    const summary: InventorySummary = {
      totalItems: 0,
      available: 0,
      reserved: 0,
      pickedUp: 0,
      inTransit: 0,
      delivered: 0,
    };

    for (const record of records) {
      summary.totalItems += record.quantity;

      switch (record.status) {
        case "AVAILABLE":
          summary.available += record.quantity;
          break;

        case "RESERVED":
          summary.reserved += record.quantity;
          break;

        case "PICKED_UP":
          summary.pickedUp += record.quantity;
          break;

        case "IN_TRANSIT":
          summary.inTransit += record.quantity;
          break;

        case "DELIVERED":
          summary.delivered += record.quantity;
          break;
      }
    }

    return summary;
  }

  async updateInventory(
    locationId: string,
    category: string,
    status: InventoryStatus,
    quantity: number,
    expectedVersion: number
  ): Promise<InventoryRecord | null> {
    const keys = inventoryKeys(locationId, category, status);

    try {
      const result = await dynamoDBDocumentClient.send(
        new UpdateCommand({
          TableName: TABLE_NAME,
          Key: keys,
          UpdateExpression:
            "SET #quantity = :quantity, #version = #version + :one, #updatedAt = :updatedAt",
          ConditionExpression:
            "attribute_exists(PK) AND #version = :expectedVersion",
          ExpressionAttributeNames: {
            "#quantity": "quantity",
            "#version": "version",
            "#updatedAt": "updatedAt",
          },
          ExpressionAttributeValues: {
            ":quantity": quantity,
            ":one": 1,
            ":expectedVersion": expectedVersion,
            ":updatedAt": new Date().toISOString(),
          },
          ReturnValues: "ALL_NEW",
        })
      );

      return (
        (result.Attributes as InventoryRecord | undefined) ?? null
      );
    } catch (error) {
      if (isConditionalFailure(error)) {
        return null;
      }

      throw error;
    }
  }

  async createInventoryItem(
    item: InventoryRecord
  ): Promise<void> {
    const expectedKeys = inventoryKeys(
      item.locationId,
      item.category,
      item.status
    );

    if (
      item.PK !== expectedKeys.PK ||
      item.SK !== expectedKeys.SK ||
      item.GSI1PK !== item.status ||
      item.GSI1SK !== `${item.category}#${item.locationId}`
    ) {
      throw new InventoryValidationError(
        "Inventory item contains invalid DynamoDB keys."
      );
    }

    await dynamoDBDocumentClient.send(
      new PutCommand({
        TableName: TABLE_NAME,
        Item: item,
        ConditionExpression:
          "attribute_not_exists(PK) AND attribute_not_exists(SK)",
      })
    );
  }

  async reserveStock(
    allocations: StockAllocation[],
    requestId: string,
    allocationFingerprint: string
  ): Promise<StockReservationRecord> {
    if (
      allocations.length === 0 ||
      allocations.length > MAX_TRANSACTION_ALLOCATIONS
    ) {
      throw new InventoryValidationError(
        `Reservation must contain between 1 and ${MAX_TRANSACTION_ALLOCATIONS} allocations.`
      );
    }

    // Check whether this request has already been reserved.
    const existing = await this.getReservation(requestId);

    if (existing) {
      return this.validateExistingReservation(
        existing,
        allocationFingerprint
      );
    }

    const transactionItems = [];

    for (const allocation of allocations) {
      const available = await this.getInventoryItem(
        allocation.locationId,
        allocation.category,
        "AVAILABLE"
      );

      if (
        !available ||
        available.quantity < allocation.quantity
      ) {
        throw new InsufficientStockError(
          `Insufficient available stock for ${allocation.category} at ${allocation.locationId}.`
        );
      }

      const updatedAt = new Date().toISOString();

      // Decrease AVAILABLE stock.
      transactionItems.push({
        Update: {
          TableName: TABLE_NAME,
          Key: inventoryKeys(
            allocation.locationId,
            allocation.category,
            "AVAILABLE"
          ),
          UpdateExpression:
            "SET #quantity = #quantity - :quantity, #version = #version + :one, #updatedAt = :updatedAt",
          ConditionExpression:
            "#quantity >= :quantity AND #version = :version",
          ExpressionAttributeNames: {
            "#quantity": "quantity",
            "#version": "version",
            "#updatedAt": "updatedAt",
          },
          ExpressionAttributeValues: {
            ":quantity": allocation.quantity,
            ":one": 1,
            ":version": available.version,
            ":updatedAt": updatedAt,
          },
        },
      });

      // Increase RESERVED stock, creating the record if necessary.
      transactionItems.push({
        Update: {
          TableName: TABLE_NAME,
          Key: inventoryKeys(
            allocation.locationId,
            allocation.category,
            "RESERVED"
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
            ":status": "RESERVED",
            ":gsi1sk": `${allocation.category}#${allocation.locationId}`,
          },
        },
      });
    }

    const reservation: StockReservationRecord = {
      requestId,
      allocations,
      allocationFingerprint,
      createdAt: new Date().toISOString(),
    };

    // Store the reservation marker in the same transaction.
    transactionItems.push({
      Put: {
        TableName: TABLE_NAME,
        Item: {
          ...reservationKeys(requestId),
          recordType: "RESERVATION",
          ...reservation,
        },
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

      return reservation;
    } catch (error) {
      // A concurrent retry may have created this reservation.
      // Attempt to retrieve it without masking the original error.
      let concurrentReservation: StockReservationRecord | null = null;

      try {
        concurrentReservation = await this.getReservation(requestId);
      } catch {
        // Preserve the original transaction error.
      }

      if (concurrentReservation) {
        return this.validateExistingReservation(
          concurrentReservation,
          allocationFingerprint
        );
      }

      // Convert DynamoDB transaction conflicts into a typed domain error.
      if (isConditionalFailure(error)) {
        throw new ReservationTransactionConflictError(
          "Inventory changed during reservation. Please retry."
        );
      }

      // Preserve unexpected DynamoDB errors.
      throw error;
    }
  }

  private async getReservation(
    requestId: string
  ): Promise<StockReservationRecord | null> {
    const result = await dynamoDBDocumentClient.send(
      new GetCommand({
        TableName: TABLE_NAME,
        Key: reservationKeys(requestId),
        ConsistentRead: true,
      })
    );

    if (!result.Item) {
      return null;
    }

    return result.Item as StockReservationRecord;
  }

  private validateExistingReservation(
    existing: StockReservationRecord,
    allocationFingerprint: string
  ): StockReservationRecord {
    if (
      existing.allocationFingerprint !== allocationFingerprint
    ) {
      throw new ReservationConflictError(
        "Reservation conflict: this requestId was already used with different allocations."
      );
    }

    return existing;
  }
}
