import {
  ConditionalCheckFailedException,
  TransactionCanceledException,
} from '@aws-sdk/client-dynamodb';
import {
  QueryCommand,
  TransactWriteCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import { getDynamoDbClient } from '../../shared/dynamodb';
import { requireEnv } from '../../shared/env';
import { NotFoundError } from '../../shared/errors';
import type { NotificationRecord } from './notifications.types';

export interface NotificationPage {
  items: NotificationRecord[];
  lastEvaluatedKey?: Record<string, unknown>;
}

export class NotificationsRepository {
  /**
   * Atomically writes a deduplication lock (`DEDUP#${eventId}`) and the
   * chronological notification (`${createdAt}#${notificationId}`) for a recipient.
   * Returns true if created, false if already processed (idempotent no-op).
   */
  async createNotificationIdempotent(
    record: NotificationRecord,
    eventId: string
  ): Promise<boolean> {
    const tableName = requireEnv('NOTIFICATIONS_TABLE');
    const client = getDynamoDbClient();

    try {
      await client.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Put: {
                TableName: tableName,
                Item: {
                  recipientUserId: record.recipientUserId,
                  sk: `DEDUP#${eventId}`,
                  deduplicationKey: record.deduplicationKey,
                  createdAt: record.createdAt,
                },
                ConditionExpression:
                  'attribute_not_exists(recipientUserId) AND attribute_not_exists(sk)',
              },
            },
            {
              Put: {
                TableName: tableName,
                Item: record,
                ConditionExpression:
                  'attribute_not_exists(recipientUserId) AND attribute_not_exists(sk)',
              },
            },
          ],
        })
      );
      return true;
    } catch (err) {
      if (err instanceof TransactionCanceledException) {
        return false;
      }
      throw err;
    }
  }

  async listNotifications(
    recipientUserId: string,
    limit: number,
    exclusiveStartKey?: Record<string, unknown>
  ): Promise<NotificationPage> {
    const tableName = requireEnv('NOTIFICATIONS_TABLE');
    const client = getDynamoDbClient();

    const result = await client.send(
      new QueryCommand({
        TableName: tableName,
        KeyConditionExpression: 'recipientUserId = :recipientUserId',
        FilterExpression: 'attribute_exists(notificationId)',
        ExpressionAttributeValues: {
          ':recipientUserId': recipientUserId,
        },
        ScanIndexForward: false,
        Limit: limit,
        ...(exclusiveStartKey ? { ExclusiveStartKey: exclusiveStartKey } : {}),
      })
    );

    return {
      items: (result.Items ?? []) as NotificationRecord[],
      lastEvaluatedKey: result.LastEvaluatedKey as
        | Record<string, unknown>
        | undefined,
    };
  }

  async markNotificationRead(
    recipientUserId: string,
    notificationId: string,
    readAt: string
  ): Promise<NotificationRecord> {
    const tableName = requireEnv('NOTIFICATIONS_TABLE');
    const client = getDynamoDbClient();

    let existing: NotificationRecord | undefined;
    let cursor: Record<string, unknown> | undefined;
    do {
      const lookup = await client.send(new QueryCommand({
        TableName: tableName, KeyConditionExpression: 'recipientUserId = :recipientUserId',
        FilterExpression: 'notificationId = :notificationId',
        ExpressionAttributeValues: { ':recipientUserId': recipientUserId, ':notificationId': notificationId },
        ...(cursor ? { ExclusiveStartKey: cursor } : {}),
      }));
      existing = lookup.Items?.[0] as NotificationRecord | undefined;
      cursor = lookup.LastEvaluatedKey;
    } while (!existing && cursor);

    if (!existing) {
      throw new NotFoundError('Notification not found');
    }

    try {
      const updated = await client.send(
        new UpdateCommand({
          TableName: tableName,
          Key: {
            recipientUserId,
            sk: existing.sk,
          },
          UpdateExpression:
            'SET isRead = :isRead, readAt = if_not_exists(readAt, :readAt)',
          ConditionExpression:
            'attribute_exists(recipientUserId) AND attribute_exists(sk)',
          ExpressionAttributeValues: {
            ':isRead': true,
            ':readAt': readAt,
          },
          ReturnValues: 'ALL_NEW',
        })
      );

      return updated.Attributes as NotificationRecord;
    } catch (err) {
      if (err instanceof ConditionalCheckFailedException) {
        throw new NotFoundError('Notification not found');
      }
      throw err;
    }
  }
}
