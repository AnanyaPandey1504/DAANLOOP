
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
  DeliveryTransitionConflictError,
  DeliveryTransitionTransactionConflictError,
} from "../errors/inventoryErrors";

import type {
  InventoryStatus,
  StockAllocation,
} from "../types/inventory.types";

import type {
  ReservedAllocation,
} from "../modules/ngo-requests/ngo-requests.types";

import type {
  DeliveryDiscrepancyItem,
} from "../modules/deliveries/deliveries.types";

import type {
  InventoryRecord,
  InventoryRepository,
  InventorySummary,
  StockReservationRecord,
  DeliveryTransitionType,
} from "./inventoryRepository";

const TABLE_NAME =
  process.env.INVENTORY_TABLE_NAME || "DaanLoopInventory";

const RESERVATION_SK = "RESERVATION";

const MAX_TRANSACTION_ITEMS = 100;
const MAX_TRANSACTION_ALLOCATIONS = 49;
const MAX_DISCREPANCY_ALLOCATIONS = 24;

type DeliveryTransitionRecord = {
  PK: string;
  SK: string;
  recordType: "DELIVERY_TRANSITION";
  deliveryId: string;
  transitionType: string;
  fingerprint: string;
  createdAt: string;
};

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

function deliveryTransitionKeys(
  deliveryId: string,
  transitionType: string
) {
  return {
    PK: `DELIVERY#${deliveryId}`,
    SK: `TRANSITION#${transitionType}`,
  };
}

function discrepancyKeys(
  deliveryId: string,
  locationId: string,
  category: string
) {
  return {
    PK: `DELIVERY#${deliveryId}`,
    SK: `DISCREPANCY#${encodeURIComponent(locationId)}#${encodeURIComponent(category)}`,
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

function normalizeDeliveryId(deliveryId: string): string {
  if (
    typeof deliveryId !== "string" ||
    !deliveryId.trim()
  ) {
    throw new InventoryValidationError(
      "Delivery ID is required."
    );
  }

  return deliveryId.trim();
}

/**
 * Normalize delivery allocations and reject duplicate
 * location/category pairs.
 */
function normalizeDeliveryAllocations(
  allocations: ReservedAllocation[]
): ReservedAllocation[] {
  if (
    !Array.isArray(allocations) ||
    allocations.length === 0
  ) {
    throw new InventoryValidationError(
      "At least one delivery allocation is required."
    );
  }

  const seen = new Set<string>();

  const normalized = allocations.map((allocation) => {
    if (!allocation || typeof allocation !== "object") {
      throw new InventoryValidationError(
        "Invalid delivery allocation."
      );
    }

    const locationId =
      typeof allocation.locationId === "string"
        ? allocation.locationId.trim()
        : "";

    const category =
      typeof allocation.category === "string"
        ? allocation.category.trim()
        : "";

    const quantity = allocation.quantity;

    if (!locationId || !category) {
      throw new InventoryValidationError(
        "Every delivery allocation must contain a valid locationId and category."
      );
    }

    if (
      !Number.isSafeInteger(quantity) ||
      quantity <= 0
    ) {
      throw new InventoryValidationError(
        "Delivery allocation quantity must be a positive safe integer."
      );
    }

    const key = JSON.stringify([
      locationId,
      category,
    ]);

    if (seen.has(key)) {
      throw new InventoryValidationError(
        `Duplicate delivery allocation for ${locationId} - ${category}.`
      );
    }

    seen.add(key);

    return {
      locationId,
      category,
      quantity,
    };
  });

  return normalized.sort((a, b) => {
    const locationComparison =
      a.locationId.localeCompare(b.locationId);

    return locationComparison !== 0
      ? locationComparison
      : a.category.localeCompare(b.category);
  });
}

/**
 * Normalize discrepancy items and reject duplicate pairs.
 */
function normalizeDiscrepancyItems(
  items: DeliveryDiscrepancyItem[]
): DeliveryDiscrepancyItem[] {
  if (!Array.isArray(items)) {
    throw new InventoryValidationError(
      "Discrepancy items must be an array."
    );
  }

  const seen = new Set<string>();

  const normalized = items.map((item) => {
    if (!item || typeof item !== "object") {
      throw new InventoryValidationError(
        "Invalid delivery discrepancy item."
      );
    }

    const locationId =
      typeof item.locationId === "string"
        ? item.locationId.trim()
        : "";

    const category =
      typeof item.category === "string"
        ? item.category.trim()
        : "";

    if (!locationId || !category) {
      throw new InventoryValidationError(
        "Every discrepancy item must contain a valid locationId and category."
      );
    }

    const key = JSON.stringify([
      locationId,
      category,
    ]);

    if (seen.has(key)) {
      throw new InventoryValidationError(
        `Duplicate discrepancy item for ${locationId} - ${category}.`
      );
    }

    seen.add(key);

    const {
      expectedQuantity,
      receivedQuantity,
      missingQuantity,
    } = item;

    if (
      !Number.isSafeInteger(expectedQuantity) ||
      !Number.isSafeInteger(receivedQuantity) ||
      !Number.isSafeInteger(missingQuantity) ||
      expectedQuantity <= 0 ||
      receivedQuantity < 0 ||
      missingQuantity < 0 ||
      receivedQuantity + missingQuantity !== expectedQuantity
    ) {
      throw new InventoryValidationError(
        "Invalid discrepancy quantities. Expected quantity must equal received quantity plus missing quantity."
      );
    }

    return {
      locationId,
      category,
      expectedQuantity,
      receivedQuantity,
      missingQuantity,
      ...(item.notes !== undefined
        ? { notes: item.notes }
        : {}),
    };
  });

  return normalized.sort((a, b) => {
    const locationComparison =
      a.locationId.localeCompare(b.locationId);

    return locationComparison !== 0
      ? locationComparison
      : a.category.localeCompare(b.category);
  });
}

/**
 * Creates a DynamoDB update that increments or creates
 * an inventory status record.
 */
function buildDestinationUpdate(
  locationId: string,
  category: string,
  status: InventoryStatus,
  quantity: number,
  updatedAt: string
) {
  return {
    Update: {
      TableName: TABLE_NAME,
      Key: inventoryKeys(locationId, category, status),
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
        ":quantity": quantity,
        ":one": 1,
        ":updatedAt": updatedAt,
        ":locationId": locationId,
        ":category": category,
        ":status": status,
        ":gsi1sk": `${category}#${locationId}`,
      },
    },
  };
}

export class DynamoDBInventoryRepository
  implements InventoryRepository
{
  async getInventory(filters?: {
    locationId?: string;
    category?: string;
    status?: InventoryStatus;
  }): Promise<InventoryRecord[]> {
    const records: InventoryRecord[] = [];
    let exclusiveStartKey: Record<string, unknown> | undefined;

    if (filters?.locationId) {
      do {
        const result = await dynamoDBDocumentClient.send(
          new QueryCommand({
            TableName: TABLE_NAME,
            KeyConditionExpression: "PK = :pk",
            ExpressionAttributeValues: {
              ":pk": filters.locationId,
            },
            ...(exclusiveStartKey ? { ExclusiveStartKey: exclusiveStartKey } : {}),
          })
        );

        records.push(...((result.Items ?? []) as InventoryRecord[]));
        exclusiveStartKey = result.LastEvaluatedKey as
          | Record<string, unknown>
          | undefined;
      } while (exclusiveStartKey);
    } else if (filters?.status) {
      do {
        const result = await dynamoDBDocumentClient.send(
          new QueryCommand({
            TableName: TABLE_NAME,
            IndexName: "GSI1",
            KeyConditionExpression: "GSI1PK = :status",
            ExpressionAttributeValues: {
              ":status": filters.status,
            },
            ...(exclusiveStartKey ? { ExclusiveStartKey: exclusiveStartKey } : {}),
          })
        );

        records.push(...((result.Items ?? []) as InventoryRecord[]));
        exclusiveStartKey = result.LastEvaluatedKey as
          | Record<string, unknown>
          | undefined;
      } while (exclusiveStartKey);
    } else {
      do {
        const result = await dynamoDBDocumentClient.send(
          new ScanCommand({
            TableName: TABLE_NAME,
            ...(exclusiveStartKey ? { ExclusiveStartKey: exclusiveStartKey } : {}),
          })
        );

        records.push(...((result.Items ?? []) as InventoryRecord[]));
        exclusiveStartKey = result.LastEvaluatedKey as
          | Record<string, unknown>
          | undefined;
      } while (exclusiveStartKey);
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
        !String(record.PK).startsWith("REQUEST#") &&
        !String(record.PK).startsWith("DELIVERY#")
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

    return (
      (result.Item as InventoryRecord | undefined) ?? null
    );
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

        case "DISCREPANCY":
          // Missing stock is tracked separately from delivered stock.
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
    const keys = inventoryKeys(
      locationId,
      category,
      status
    );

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

      if (isConditionalFailure(error)) {
        throw new ReservationTransactionConflictError(
          "Inventory changed during reservation. Please retry."
        );
      }

      throw error;
    }
  }

  /**
   * Atomically performs pickup, transit or full-delivery transitions.
   *
   * Idempotency key: deliveryId + transitionType.
   */
  async transitionInventory(
    allocations: ReservedAllocation[],
    deliveryId: string,
    transitionType: DeliveryTransitionType
  ): Promise<void> {
    const normalizedDeliveryId =
      normalizeDeliveryId(deliveryId);

    const normalizedAllocations =
      normalizeDeliveryAllocations(allocations);

    if (
      normalizedAllocations.length * 2 + 1 >
      MAX_TRANSACTION_ITEMS
    ) {
      throw new InventoryValidationError(
        "Delivery transition exceeds DynamoDB's transaction item limit."
      );
    }

    const transitionMap = {
      PICKED_UP: {
        source: "RESERVED",
        destination: "PICKED_UP",
      },
      IN_TRANSIT: {
        source: "PICKED_UP",
        destination: "IN_TRANSIT",
      },
      DELIVERED: {
        source: "IN_TRANSIT",
        destination: "DELIVERED",
      },
    } as const;

    const transition = transitionMap[transitionType];

    if (!transition) {
      throw new InventoryValidationError(
        "Unsupported delivery transition type."
      );
    }

    const fingerprint = JSON.stringify(
      normalizedAllocations
    );

    const markerKeys = deliveryTransitionKeys(
      normalizedDeliveryId,
      transitionType
    );

    const existing = await this.getDeliveryTransition(
      markerKeys
    );

    if (existing) {
      this.validateExistingDeliveryTransition(
        existing,
        fingerprint
      );
      return;
    }

    const sourceRecords: InventoryRecord[] = [];

    for (const allocation of normalizedAllocations) {
      const source = await this.getInventoryItem(
        allocation.locationId,
        allocation.category,
        transition.source
      );

      if (
        !source ||
        source.quantity < allocation.quantity
      ) {
        throw new InsufficientStockError(
          `Insufficient ${transition.source} stock for ${allocation.category} at ${allocation.locationId}.`
        );
      }

      sourceRecords.push(source);
    }

    const updatedAt = new Date().toISOString();
    const transactionItems = [];

    for (let index = 0; index < normalizedAllocations.length; index++) {
      const allocation = normalizedAllocations[index];
      const source = sourceRecords[index];

      // Decrease the source status with a version and quantity check.
      transactionItems.push({
        Update: {
          TableName: TABLE_NAME,
          Key: inventoryKeys(
            allocation.locationId,
            allocation.category,
            transition.source
          ),
          UpdateExpression:
            "SET #quantity = #quantity - :quantity, #version = #version + :one, #updatedAt = :updatedAt",
          ConditionExpression:
            "attribute_exists(PK) AND #quantity >= :quantity AND #version = :version",
          ExpressionAttributeNames: {
            "#quantity": "quantity",
            "#version": "version",
            "#updatedAt": "updatedAt",
          },
          ExpressionAttributeValues: {
            ":quantity": allocation.quantity,
            ":one": 1,
            ":version": source.version,
            ":updatedAt": updatedAt,
          },
        },
      });

      // Increase or create the destination status record.
      transactionItems.push(
        buildDestinationUpdate(
          allocation.locationId,
          allocation.category,
          transition.destination,
          allocation.quantity,
          updatedAt
        )
      );
    }

    const marker: DeliveryTransitionRecord = {
      ...markerKeys,
      recordType: "DELIVERY_TRANSITION",
      deliveryId: normalizedDeliveryId,
      transitionType,
      fingerprint,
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
    } catch (error) {
      let concurrentTransition:
        DeliveryTransitionRecord | null = null;

      try {
        concurrentTransition =
          await this.getDeliveryTransition(markerKeys);
      } catch {
        // Preserve the original transaction error.
      }

      if (concurrentTransition) {
        this.validateExistingDeliveryTransition(
          concurrentTransition,
          fingerprint
        );
        return;
      }

      if (isConditionalFailure(error)) {
        throw new DeliveryTransitionTransactionConflictError(
          "Inventory changed during the delivery transition. Refresh and retry."
        );
      }

      throw error;
    }
  }

  /**
   * Atomically records a partial delivery.
   *
   * Received quantities move to DELIVERED.
   * Missing quantities move to DISCREPANCY.
   * Discrepancy details and the idempotency marker are
   * stored in the same DynamoDB transaction.
   */
  async recordDeliveryDiscrepancy(
    allocations: ReservedAllocation[],
    discrepancyItems: DeliveryDiscrepancyItem[],
    deliveryId: string
  ): Promise<void> {
    const normalizedDeliveryId =
      normalizeDeliveryId(deliveryId);

    const normalizedAllocations =
      normalizeDeliveryAllocations(allocations);

    const normalizedDiscrepancies =
      normalizeDiscrepancyItems(discrepancyItems);

    if (
      normalizedAllocations.length >
      MAX_DISCREPANCY_ALLOCATIONS
    ) {
      throw new InventoryValidationError(
        `Discrepancy recording supports a maximum of ${MAX_DISCREPANCY_ALLOCATIONS} allocations per atomic transaction.`
      );
    }

    if (
      normalizedAllocations.length !==
      normalizedDiscrepancies.length
    ) {
      throw new InventoryValidationError(
        "Every delivery allocation must have exactly one discrepancy item."
      );
    }

    const discrepancyMap = new Map(
      normalizedDiscrepancies.map((item) => [
        JSON.stringify([item.locationId, item.category]),
        item,
      ])
    );

    for (const allocation of normalizedAllocations) {
      const key = JSON.stringify([
        allocation.locationId,
        allocation.category,
      ]);

      const discrepancy = discrepancyMap.get(key);

      if (!discrepancy) {
        throw new InventoryValidationError(
          `Missing discrepancy details for ${allocation.locationId} - ${allocation.category}.`
        );
      }

      if (
        discrepancy.expectedQuantity !== allocation.quantity
      ) {
        throw new InventoryValidationError(
          `Expected quantity does not match allocation for ${allocation.locationId} - ${allocation.category}.`
        );
      }
    }

    const fingerprint = JSON.stringify({
      allocations: normalizedAllocations,
      discrepancies: normalizedDiscrepancies,
    });

    const markerKeys = deliveryTransitionKeys(
      normalizedDeliveryId,
      "DISCREPANCY"
    );

    const existing = await this.getDeliveryTransition(
      markerKeys
    );

    if (existing) {
      this.validateExistingDeliveryTransition(
        existing,
        fingerprint
      );
      return;
    }

    const sourceRecords: InventoryRecord[] = [];

    for (const allocation of normalizedAllocations) {
      const source = await this.getInventoryItem(
        allocation.locationId,
        allocation.category,
        "IN_TRANSIT"
      );

      if (
        !source ||
        source.quantity < allocation.quantity
      ) {
        throw new InsufficientStockError(
          `Insufficient IN_TRANSIT stock for ${allocation.category} at ${allocation.locationId}.`
        );
      }

      sourceRecords.push(source);
    }

    const updatedAt = new Date().toISOString();
    const transactionItems = [];

    for (let index = 0; index < normalizedAllocations.length; index++) {
      const allocation = normalizedAllocations[index];
      const discrepancy = discrepancyMap.get(
        JSON.stringify([
          allocation.locationId,
          allocation.category,
        ])
      );

      const source = sourceRecords[index];

      if (!discrepancy) {
        throw new InventoryValidationError(
          "Discrepancy mapping failed."
        );
      }

      // Decrease the entire expected quantity from IN_TRANSIT.
      transactionItems.push({
        Update: {
          TableName: TABLE_NAME,
          Key: inventoryKeys(
            allocation.locationId,
            allocation.category,
            "IN_TRANSIT"
          ),
          UpdateExpression:
            "SET #quantity = #quantity - :quantity, #version = #version + :one, #updatedAt = :updatedAt",
          ConditionExpression:
            "attribute_exists(PK) AND #quantity >= :quantity AND #version = :version",
          ExpressionAttributeNames: {
            "#quantity": "quantity",
            "#version": "version",
            "#updatedAt": "updatedAt",
          },
          ExpressionAttributeValues: {
            ":quantity": allocation.quantity,
            ":one": 1,
            ":version": source.version,
            ":updatedAt": updatedAt,
          },
        },
      });

      // Received clothing moves to DELIVERED.
      if (discrepancy.receivedQuantity > 0) {
        transactionItems.push(
          buildDestinationUpdate(
            allocation.locationId,
            allocation.category,
            "DELIVERED",
            discrepancy.receivedQuantity,
            updatedAt
          )
        );
      }

      // Missing clothing moves to DISCREPANCY.
      if (discrepancy.missingQuantity > 0) {
        transactionItems.push(
          buildDestinationUpdate(
            allocation.locationId,
            allocation.category,
            "DISCREPANCY",
            discrepancy.missingQuantity,
            updatedAt
          )
        );
      }

      // Persist the discrepancy details for this location/category.
      transactionItems.push({
        Put: {
          TableName: TABLE_NAME,
          Item: {
            ...discrepancyKeys(
              normalizedDeliveryId,
              allocation.locationId,
              allocation.category
            ),
            recordType: "DELIVERY_DISCREPANCY",
            deliveryId: normalizedDeliveryId,
            locationId: allocation.locationId,
            category: allocation.category,
            expectedQuantity: discrepancy.expectedQuantity,
            receivedQuantity: discrepancy.receivedQuantity,
            missingQuantity: discrepancy.missingQuantity,
            ...(discrepancy.notes !== undefined
              ? { notes: discrepancy.notes }
              : {}),
            createdAt: updatedAt,
          },
          ConditionExpression:
            "attribute_not_exists(PK) AND attribute_not_exists(SK)",
        },
      });
    }

    if (transactionItems.length + 1 > MAX_TRANSACTION_ITEMS) {
      throw new InventoryValidationError(
        "Delivery discrepancy transaction exceeds DynamoDB's transaction item limit."
      );
    }

    const marker: DeliveryTransitionRecord = {
      ...markerKeys,
      recordType: "DELIVERY_TRANSITION",
      deliveryId: normalizedDeliveryId,
      transitionType: "DISCREPANCY",
      fingerprint,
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
    } catch (error) {
      let concurrentTransition:
        DeliveryTransitionRecord | null = null;

      try {
        concurrentTransition =
          await this.getDeliveryTransition(markerKeys);
      } catch {
        // Preserve the original transaction error.
      }

      if (concurrentTransition) {
        this.validateExistingDeliveryTransition(
          concurrentTransition,
          fingerprint
        );
        return;
      }

      if (isConditionalFailure(error)) {
        throw new DeliveryTransitionTransactionConflictError(
          "Inventory changed during discrepancy recording. Refresh and retry."
        );
      }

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

  private async getDeliveryTransition(
    keys: { PK: string; SK: string }
  ): Promise<DeliveryTransitionRecord | null> {
    const result = await dynamoDBDocumentClient.send(
      new GetCommand({
        TableName: TABLE_NAME,
        Key: keys,
        ConsistentRead: true,
      })
    );

    if (!result.Item) {
      return null;
    }

    return result.Item as DeliveryTransitionRecord;
  }

  private validateExistingDeliveryTransition(
    existing: DeliveryTransitionRecord,
    fingerprint: string
  ): void {
    if (existing.fingerprint !== fingerprint) {
      throw new DeliveryTransitionConflictError(
        "Delivery transition conflict: this deliveryId and transition type were already used with different input."
      );
    }
  }
}
