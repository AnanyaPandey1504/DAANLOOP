import { QueryCommand, ScanCommand } from '@aws-sdk/lib-dynamodb';
import { getDynamoDbClient } from '../../../shared/dynamodb';
import { requireEnv } from '../../../shared/env';
import type { NgoRequestStatus } from '../../ngo-requests/ngo-requests.types';

export class AdminDashboardRepository {
  async countNgoRequestsByStatus(status: NgoRequestStatus): Promise<number> {
    const tableName = requireEnv('NGO_REQUESTS_TABLE');
    const client = getDynamoDbClient();

    const result = await client.send(
      new QueryCommand({
        TableName: tableName,
        IndexName: 'StatusIndex',
        KeyConditionExpression: '#status = :status',
        ExpressionAttributeNames: {
          '#status': 'status',
        },
        ExpressionAttributeValues: {
          ':status': status,
        },
        Select: 'COUNT',
      })
    );

    return result.Count ?? 0;
  }

  async countDeliveries(): Promise<{ active: number; completed: number }> {
    const tableName = requireEnv('DELIVERIES_TABLE');
    const client = getDynamoDbClient();

    let active = 0;
    let completed = 0;
    let exclusiveStartKey: Record<string, unknown> | undefined;

    do {
      const result = await client.send(
        new ScanCommand({
          TableName: tableName,
          ProjectionExpression: '#status',
          ExpressionAttributeNames: {
            '#status': 'status',
          },
          Limit: 100,
          ...(exclusiveStartKey ? { ExclusiveStartKey: exclusiveStartKey } : {}),
        })
      );

      for (const item of result.Items ?? []) {
        const status = item.status as string | undefined;
        if (status === 'DELIVERED') {
          completed += 1;
        } else if (
          status === 'PENDING_ASSIGNMENT' ||
          status === 'ASSIGNED' ||
          status === 'PICKED_UP' ||
          status === 'IN_TRANSIT' ||
          status === 'DISCREPANCY'
        ) {
          active += 1;
        }
      }

      exclusiveStartKey = result.LastEvaluatedKey as
        | Record<string, unknown>
        | undefined;
    } while (exclusiveStartKey);

    return { active, completed };
  }
}
