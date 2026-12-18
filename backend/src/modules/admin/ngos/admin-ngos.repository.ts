import { QueryCommand } from '@aws-sdk/lib-dynamodb';
import { getDynamoDbClient } from '../../../shared/dynamodb';
import { requireEnv } from '../../../shared/env';

export interface NgoRequestActivity {
  totalRequests: number;
  pendingRequests: number;
  approvedRequests: number;
  partiallyApprovedRequests: number;
  rejectedRequests: number;
  lastRequestedAt?: string;
}

export interface NgoDeliveryActivity {
  activeDeliveries: number;
  completedDeliveries: number;
  lastDeliveryAt?: string;
}

export class AdminNgosRepository {
  async getRequestActivity(ngoId: string): Promise<NgoRequestActivity> {
    const tableName = requireEnv('NGO_REQUESTS_TABLE');
    const client = getDynamoDbClient();

    let totalRequests = 0;
    let pendingRequests = 0;
    let approvedRequests = 0;
    let partiallyApprovedRequests = 0;
    let rejectedRequests = 0;
    let lastRequestedAt: string | undefined;
    let exclusiveStartKey: Record<string, unknown> | undefined;

    do {
      const result = await client.send(
        new QueryCommand({
          TableName: tableName,
          IndexName: 'NgoIndex',
          KeyConditionExpression: 'ngoId = :ngoId',
          ProjectionExpression: '#status, requestedAt',
          ExpressionAttributeNames: {
            '#status': 'status',
          },
          ExpressionAttributeValues: {
            ':ngoId': ngoId,
          },
          ScanIndexForward: false,
          Limit: 100,
          ...(exclusiveStartKey ? { ExclusiveStartKey: exclusiveStartKey } : {}),
        })
      );

      for (const item of result.Items ?? []) {
        totalRequests += 1;
        if (!lastRequestedAt && typeof item.requestedAt === 'string') {
          lastRequestedAt = item.requestedAt;
        }
        switch (item.status) {
          case 'PENDING':
            pendingRequests += 1;
            break;
          case 'APPROVED':
            approvedRequests += 1;
            break;
          case 'PARTIALLY_APPROVED':
            partiallyApprovedRequests += 1;
            break;
          case 'REJECTED':
            rejectedRequests += 1;
            break;
        }
      }

      exclusiveStartKey = result.LastEvaluatedKey as
        | Record<string, unknown>
        | undefined;
    } while (exclusiveStartKey);

    return {
      totalRequests,
      pendingRequests,
      approvedRequests,
      partiallyApprovedRequests,
      rejectedRequests,
      ...(lastRequestedAt ? { lastRequestedAt } : {}),
    };
  }

  async getDeliveryActivity(ngoId: string): Promise<NgoDeliveryActivity> {
    const tableName = requireEnv('DELIVERIES_TABLE');
    const client = getDynamoDbClient();

    let activeDeliveries = 0;
    let completedDeliveries = 0;
    let lastDeliveryAt: string | undefined;
    let exclusiveStartKey: Record<string, unknown> | undefined;

    do {
      const result = await client.send(
        new QueryCommand({
          TableName: tableName,
          IndexName: 'NgoDeliveryIndex',
          KeyConditionExpression: 'ngoId = :ngoId',
          ProjectionExpression: '#status, createdAt',
          ExpressionAttributeNames: {
            '#status': 'status',
          },
          ExpressionAttributeValues: {
            ':ngoId': ngoId,
          },
          ScanIndexForward: false,
          Limit: 100,
          ...(exclusiveStartKey ? { ExclusiveStartKey: exclusiveStartKey } : {}),
        })
      );

      for (const item of result.Items ?? []) {
        if (!lastDeliveryAt && typeof item.createdAt === 'string') {
          lastDeliveryAt = item.createdAt;
        }
        if (item.status === 'DELIVERED') {
          completedDeliveries += 1;
        } else if (
          item.status === 'PENDING_ASSIGNMENT' ||
          item.status === 'ASSIGNED' ||
          item.status === 'PICKED_UP' ||
          item.status === 'IN_TRANSIT' ||
          item.status === 'DISCREPANCY'
        ) {
          activeDeliveries += 1;
        }
      }

      exclusiveStartKey = result.LastEvaluatedKey as
        | Record<string, unknown>
        | undefined;
    } while (exclusiveStartKey);

    return {
      activeDeliveries,
      completedDeliveries,
      ...(lastDeliveryAt ? { lastDeliveryAt } : {}),
    };
  }
}
