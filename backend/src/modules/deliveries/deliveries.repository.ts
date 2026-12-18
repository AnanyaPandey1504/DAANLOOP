import {
  ConditionalCheckFailedException,
  TransactionCanceledException,
} from '@aws-sdk/client-dynamodb';
import {
  GetCommand,
  QueryCommand,
  ScanCommand,
  TransactWriteCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import { getDynamoDbClient } from '../../shared/dynamodb';
import { requireEnv } from '../../shared/env';
import { ConflictError } from '../../shared/errors';
import { isConditionalTransactionError } from '../../shared/transactions';
import type { DeliveryDiscrepancy, DeliveryRecord } from './deliveries.types';

export interface DeliveryPage {
  items: DeliveryRecord[];
  lastEvaluatedKey?: Record<string, unknown>;
}

export class DeliveriesRepository {
  async createDeliveryForRequest(record: DeliveryRecord): Promise<void> {
    const deliveriesTable = requireEnv('DELIVERIES_TABLE');
    const requestsTable = requireEnv('NGO_REQUESTS_TABLE');
    const client = getDynamoDbClient();

    try {
      await client.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Put: {
                TableName: deliveriesTable,
                Item: record,
                ConditionExpression: 'attribute_not_exists(deliveryId)',
              },
            },
            {
              Update: {
                TableName: requestsTable,
                Key: { requestId: record.requestId },
                UpdateExpression: 'SET deliveryId = :deliveryId',
                ConditionExpression:
                  'attribute_exists(requestId) AND attribute_not_exists(deliveryId) AND (#status = :approved OR #status = :partiallyApproved)',
                ExpressionAttributeNames: {
                  '#status': 'status',
                },
                ExpressionAttributeValues: {
                  ':deliveryId': record.deliveryId,
                  ':approved': 'APPROVED',
                  ':partiallyApproved': 'PARTIALLY_APPROVED',
                },
              },
            },
          ],
        })
      );
    } catch (err) {
      if (err instanceof TransactionCanceledException && isConditionalTransactionError(err)) {
        throw new ConflictError(
          'Delivery already exists for this request or request is not in an approved state'
        );
      }
      throw err;
    }
  }

  async getDeliveryById(deliveryId: string): Promise<DeliveryRecord | null> {
    const tableName = requireEnv('DELIVERIES_TABLE');
    const client = getDynamoDbClient();

    const result = await client.send(
      new GetCommand({
        TableName: tableName,
        Key: { deliveryId },
        ConsistentRead: true,
      })
    );

    return (result.Item as DeliveryRecord | undefined) ?? null;
  }

  async listAllDeliveries(
    limit: number,
    exclusiveStartKey?: Record<string, unknown>
  ): Promise<DeliveryPage> {
    const tableName = requireEnv('DELIVERIES_TABLE');
    const client = getDynamoDbClient();

    const result = await client.send(
      new ScanCommand({
        TableName: tableName,
        Limit: limit,
        ...(exclusiveStartKey ? { ExclusiveStartKey: exclusiveStartKey } : {}),
      })
    );

    return {
      items: (result.Items ?? []) as DeliveryRecord[],
      lastEvaluatedKey: result.LastEvaluatedKey as
        | Record<string, unknown>
        | undefined,
    };
  }

  async listByVolunteer(
    volunteerId: string,
    limit: number,
    exclusiveStartKey?: Record<string, unknown>
  ): Promise<DeliveryPage> {
    const tableName = requireEnv('DELIVERIES_TABLE');
    const client = getDynamoDbClient();

    const result = await client.send(
      new QueryCommand({
        TableName: tableName,
        IndexName: 'VolunteerDeliveryIndex',
        KeyConditionExpression: 'assignedVolunteerId = :volunteerId',
        ExpressionAttributeValues: {
          ':volunteerId': volunteerId,
        },
        ScanIndexForward: false,
        Limit: limit,
        ...(exclusiveStartKey ? { ExclusiveStartKey: exclusiveStartKey } : {}),
      })
    );

    return {
      items: (result.Items ?? []) as DeliveryRecord[],
      lastEvaluatedKey: result.LastEvaluatedKey as
        | Record<string, unknown>
        | undefined,
    };
  }

  async listByNgo(
    ngoId: string,
    limit: number,
    exclusiveStartKey?: Record<string, unknown>
  ): Promise<DeliveryPage> {
    const tableName = requireEnv('DELIVERIES_TABLE');
    const client = getDynamoDbClient();

    const result = await client.send(
      new QueryCommand({
        TableName: tableName,
        IndexName: 'NgoDeliveryIndex',
        KeyConditionExpression: 'ngoId = :ngoId',
        ExpressionAttributeValues: {
          ':ngoId': ngoId,
        },
        ScanIndexForward: false,
        Limit: limit,
        ...(exclusiveStartKey ? { ExclusiveStartKey: exclusiveStartKey } : {}),
      })
    );

    return {
      items: (result.Items ?? []) as DeliveryRecord[],
      lastEvaluatedKey: result.LastEvaluatedKey as
        | Record<string, unknown>
        | undefined,
    };
  }

  async assignVolunteer(
    deliveryId: string,
    volunteerId: string,
    now: string
  ): Promise<DeliveryRecord> {
    return this.conditionalUpdate(
      deliveryId,
      'SET #status = :assigned, assignedVolunteerId = :volunteerId, assignedAt = :now, updatedAt = :now',
      'attribute_exists(deliveryId) AND #status = :pendingAssignment',
      {
        ':assigned': 'ASSIGNED',
        ':volunteerId': volunteerId,
        ':now': now,
        ':pendingAssignment': 'PENDING_ASSIGNMENT',
      },
      'Only PENDING_ASSIGNMENT deliveries can be assigned'
    );
  }

  async markPickedUp(
    deliveryId: string,
    volunteerId: string,
    now: string
  ): Promise<DeliveryRecord> {
    return this.conditionalUpdate(
      deliveryId,
      'SET #status = :pickedUp, pickedUpAt = :now, updatedAt = :now',
      'attribute_exists(deliveryId) AND assignedVolunteerId = :volunteerId AND #status = :assigned',
      {
        ':pickedUp': 'PICKED_UP',
        ':volunteerId': volunteerId,
        ':now': now,
        ':assigned': 'ASSIGNED',
      },
      'Only ASSIGNED deliveries assigned to you can be marked picked up'
    );
  }

  async markInTransit(
    deliveryId: string,
    volunteerId: string,
    now: string
  ): Promise<DeliveryRecord> {
    return this.conditionalUpdate(
      deliveryId,
      'SET #status = :inTransit, dispatchedAt = :now, updatedAt = :now',
      'attribute_exists(deliveryId) AND assignedVolunteerId = :volunteerId AND #status = :pickedUp',
      {
        ':inTransit': 'IN_TRANSIT',
        ':volunteerId': volunteerId,
        ':now': now,
        ':pickedUp': 'PICKED_UP',
      },
      'Only PICKED_UP deliveries assigned to you can be dispatched'
    );
  }

  async markDelivered(
    deliveryId: string,
    ngoId: string,
    now: string
  ): Promise<DeliveryRecord> {
    return this.conditionalUpdate(
      deliveryId,
      'SET #status = :delivered, confirmedAt = :now, updatedAt = :now',
      'attribute_exists(deliveryId) AND ngoId = :ngoId AND #status = :inTransit',
      {
        ':delivered': 'DELIVERED',
        ':ngoId': ngoId,
        ':now': now,
        ':inTransit': 'IN_TRANSIT',
      },
      'Only IN_TRANSIT deliveries can be confirmed'
    );
  }

  async markDiscrepancy(
    deliveryId: string,
    ngoId: string,
    discrepancy: DeliveryDiscrepancy,
    now: string
  ): Promise<DeliveryRecord> {
    return this.conditionalUpdate(
      deliveryId,
      'SET #status = :discrepancyStatus, discrepancy = :discrepancy, updatedAt = :now',
      'attribute_exists(deliveryId) AND ngoId = :ngoId AND #status = :inTransit',
      {
        ':discrepancyStatus': 'DISCREPANCY',
        ':discrepancy': discrepancy,
        ':ngoId': ngoId,
        ':now': now,
        ':inTransit': 'IN_TRANSIT',
      },
      'Only IN_TRANSIT deliveries can report a discrepancy'
    );
  }

  private async conditionalUpdate(
    deliveryId: string,
    updateExpression: string,
    conditionExpression: string,
    expressionAttributeValues: Record<string, unknown>,
    conflictMessage: string
  ): Promise<DeliveryRecord> {
    const tableName = requireEnv('DELIVERIES_TABLE');
    const client = getDynamoDbClient();

    try {
      const result = await client.send(
        new UpdateCommand({
          TableName: tableName,
          Key: { deliveryId },
          UpdateExpression: updateExpression,
          ConditionExpression: conditionExpression,
          ExpressionAttributeNames: {
            '#status': 'status',
          },
          ExpressionAttributeValues: expressionAttributeValues,
          ReturnValues: 'ALL_NEW',
        })
      );

      return result.Attributes as DeliveryRecord;
    } catch (err) {
      if (err instanceof ConditionalCheckFailedException) {
        throw new ConflictError(conflictMessage);
      }
      throw err;
    }
  }
}
