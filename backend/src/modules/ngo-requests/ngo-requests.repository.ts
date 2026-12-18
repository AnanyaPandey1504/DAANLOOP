import { ConditionalCheckFailedException } from '@aws-sdk/client-dynamodb';
import { GetCommand, PutCommand, QueryCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { getDynamoDbClient } from '../../shared/dynamodb';
import { requireEnv } from '../../shared/env';
import { ConflictError } from '../../shared/errors';
import type {
  NgoRequestRecord,
  RequestedClothingItem,
  ReservedAllocation,
} from './ngo-requests.types';

export interface ApprovePendingRequestInput {
  requestId: string;
  status: 'APPROVED' | 'PARTIALLY_APPROVED';
  approvedItems: RequestedClothingItem[];
  reservedAllocations: ReservedAllocation[];
  approvedAt: string;
  approvedBy: string;
}

export interface ListByNgoPage {
  items: NgoRequestRecord[];
  lastEvaluatedKey?: Record<string, unknown>;
}

export class NgoRequestsRepository {
  async createRequest(record: NgoRequestRecord): Promise<void> {
    const tableName = requireEnv('NGO_REQUESTS_TABLE');
    const client = getDynamoDbClient();

    await client.send(
      new PutCommand({
        TableName: tableName,
        Item: record,
        ConditionExpression: 'attribute_not_exists(requestId)',
      })
    );
  }

  async listRequestsByNgo(
    ngoId: string,
    limit: number,
    exclusiveStartKey?: Record<string, unknown>
  ): Promise<ListByNgoPage> {
    const tableName = requireEnv('NGO_REQUESTS_TABLE');
    const client = getDynamoDbClient();

    const result = await client.send(
      new QueryCommand({
        TableName: tableName,
        IndexName: 'NgoIndex',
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
      items: (result.Items ?? []) as NgoRequestRecord[],
      lastEvaluatedKey: result.LastEvaluatedKey as Record<string, unknown> | undefined,
    };
  }

  async getRequestById(requestId: string): Promise<NgoRequestRecord | null> {
    const tableName = requireEnv('NGO_REQUESTS_TABLE');
    const client = getDynamoDbClient();

    const result = await client.send(
      new GetCommand({
        TableName: tableName,
        Key: { requestId },
        ConsistentRead: true,
      })
    );

    return (result.Item as NgoRequestRecord | undefined) ?? null;
  }

  async cancelPendingRequest(
    requestId: string,
    ngoId: string,
    cancelledAt: string
  ): Promise<NgoRequestRecord> {
    const tableName = requireEnv('NGO_REQUESTS_TABLE');
    const client = getDynamoDbClient();

    try {
      const result = await client.send(
        new UpdateCommand({
          TableName: tableName,
          Key: { requestId },
          UpdateExpression: 'SET #status = :cancelled, cancelledAt = :cancelledAt',
          ConditionExpression:
            'attribute_exists(requestId) AND ngoId = :ngoId AND #status = :pending',
          ExpressionAttributeNames: {
            '#status': 'status',
          },
          ExpressionAttributeValues: {
            ':cancelled': 'CANCELLED',
            ':cancelledAt': cancelledAt,
            ':ngoId': ngoId,
            ':pending': 'PENDING',
          },
          ReturnValues: 'ALL_NEW',
        })
      );

      return result.Attributes as NgoRequestRecord;
    } catch (err) {
      if (err instanceof ConditionalCheckFailedException) {
        throw new ConflictError('Only PENDING requests can be cancelled');
      }
      throw err;
    }
  }

  async rejectPendingRequest(
    requestId: string,
    rejectionReason: string,
    rejectedBy: string,
    rejectedAt: string
  ): Promise<NgoRequestRecord> {
    const tableName = requireEnv('NGO_REQUESTS_TABLE');
    const client = getDynamoDbClient();

    try {
      const result = await client.send(
        new UpdateCommand({
          TableName: tableName,
          Key: { requestId },
          UpdateExpression:
            'SET #status = :rejected, rejectionReason = :reason, rejectedBy = :rejectedBy, rejectedAt = :rejectedAt',
          ConditionExpression: 'attribute_exists(requestId) AND #status = :pending',
          ExpressionAttributeNames: {
            '#status': 'status',
          },
          ExpressionAttributeValues: {
            ':rejected': 'REJECTED',
            ':reason': rejectionReason,
            ':rejectedBy': rejectedBy,
            ':rejectedAt': rejectedAt,
            ':pending': 'PENDING',
          },
          ReturnValues: 'ALL_NEW',
        })
      );

      return result.Attributes as NgoRequestRecord;
    } catch (err) {
      if (err instanceof ConditionalCheckFailedException) {
        throw new ConflictError('Only PENDING requests can be rejected');
      }
      throw err;
    }
  }

  async approvePendingRequest(
    input: ApprovePendingRequestInput
  ): Promise<NgoRequestRecord> {
    const tableName = requireEnv('NGO_REQUESTS_TABLE');
    const client = getDynamoDbClient();

    try {
      const result = await client.send(
        new UpdateCommand({
          TableName: tableName,
          Key: { requestId: input.requestId },
          UpdateExpression:
            'SET #status = :status, approvedItems = :approvedItems, reservedAllocations = :reservedAllocations, approvedAt = :approvedAt, approvedBy = :approvedBy',
          ConditionExpression: 'attribute_exists(requestId) AND #status = :pending',
          ExpressionAttributeNames: {
            '#status': 'status',
          },
          ExpressionAttributeValues: {
            ':status': input.status,
            ':approvedItems': input.approvedItems,
            ':reservedAllocations': input.reservedAllocations,
            ':approvedAt': input.approvedAt,
            ':approvedBy': input.approvedBy,
            ':pending': 'PENDING',
          },
          ReturnValues: 'ALL_NEW',
        })
      );

      return result.Attributes as NgoRequestRecord;
    } catch (err) {
      if (err instanceof ConditionalCheckFailedException) {
        throw new ConflictError('Only PENDING requests can be approved');
      }
      throw err;
    }
  }
}
