import { QueryCommand } from '@aws-sdk/lib-dynamodb';
import { getDynamoDbClient } from '../../../shared/dynamodb';
import { requireEnv } from '../../../shared/env';

export interface VolunteerDeliveryActivity {
  assignedDeliveriesCount: number;
  completedDeliveriesCount: number;
  lastDeliveryAt?: string;
}

export class AdminVolunteersRepository {
  async getDeliveryActivity(
    volunteerId: string
  ): Promise<VolunteerDeliveryActivity> {
    const tableName = requireEnv('DELIVERIES_TABLE');
    const client = getDynamoDbClient();

    let assignedDeliveriesCount = 0;
    let completedDeliveriesCount = 0;
    let lastDeliveryAt: string | undefined;
    let exclusiveStartKey: Record<string, unknown> | undefined;

    do {
      const result = await client.send(
        new QueryCommand({
          TableName: tableName,
          IndexName: 'VolunteerDeliveryIndex',
          KeyConditionExpression: 'assignedVolunteerId = :volunteerId',
          ProjectionExpression: '#status, createdAt',
          ExpressionAttributeNames: {
            '#status': 'status',
          },
          ExpressionAttributeValues: {
            ':volunteerId': volunteerId,
          },
          ScanIndexForward: false,
          Limit: 100,
          ...(exclusiveStartKey ? { ExclusiveStartKey: exclusiveStartKey } : {}),
        })
      );

      for (const item of result.Items ?? []) {
        assignedDeliveriesCount += 1;
        if (!lastDeliveryAt && typeof item.createdAt === 'string') {
          lastDeliveryAt = item.createdAt;
        }
        if (item.status === 'DELIVERED') {
          completedDeliveriesCount += 1;
        }
      }

      exclusiveStartKey = result.LastEvaluatedKey as
        | Record<string, unknown>
        | undefined;
    } while (exclusiveStartKey);

    return {
      assignedDeliveriesCount,
      completedDeliveriesCount,
      ...(lastDeliveryAt ? { lastDeliveryAt } : {}),
    };
  }
}
