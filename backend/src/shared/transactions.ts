import { canonicalJson } from './canonical-json';
import { createHash } from 'node:crypto';
import { GetCommand, TransactWriteCommand, type TransactWriteCommandInput } from '@aws-sdk/lib-dynamodb';
import { getDynamoDbClient } from './dynamodb';
import { requireEnv } from './env';
import { ConflictError } from './errors';
import { auditWrite, publishAuditEvent } from './audit-repository';
import type { AuditLogEntry } from './audit';

export type TransactionItem = NonNullable<TransactWriteCommandInput['TransactItems']>[number];

export interface OperationKey {
  actorId: string;
  operation: string;
  key: string;
  input: unknown;
}

function identity(operation: OperationKey) {
  return {
    idempotencyKey: createHash('sha256').update(operation.actorId + ':' + operation.operation + ':' + operation.key).digest('hex'),
    fingerprint: createHash('sha256').update(canonicalJson(operation.input)).digest('hex'),
  };
}

export function isConditionalTransactionError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as { name?: string; CancellationReasons?: Array<{ Code?: string }> };
  if (err.name === 'ConditionalCheckFailedException') return true;
  if (err.name !== 'TransactionCanceledException') return false;
  const reasons = err.CancellationReasons;
  if (!Array.isArray(reasons) || reasons.length === 0) return true;
  return reasons.some((reason) => reason.Code === 'ConditionalCheckFailed' || reason.Code === 'TransactionConflict');
}

export async function readOperation<T>(operation: OperationKey): Promise<T | undefined> {
  const { idempotencyKey, fingerprint } = identity(operation);
  const response = await getDynamoDbClient().send(new GetCommand({
    TableName: requireEnv('IDEMPOTENCY_KEYS_TABLE'),
    Key: { idempotencyKey }, ConsistentRead: true,
  }));
  if (!response.Item) return undefined;
  const nowSeconds = Math.floor(Date.now() / 1000);
  if (typeof response.Item.ttl === 'number' && response.Item.ttl <= nowSeconds) {
    return undefined;
  }
  if (response.Item.fingerprint !== fingerprint) throw new ConflictError('This idempotency key is already in use.');
  return JSON.parse(response.Item.responseBody as string) as T;
}

/** Commits entity state, inventory deltas, idempotency record and audit as one DynamoDB transaction. */
export async function commitMutation<T>(items: TransactionItem[], audit: AuditLogEntry, result: T, operation?: OperationKey): Promise<T> {
  if (operation) {
    const previous = await readOperation<T>(operation);
    if (previous !== undefined) return previous;
  }
  const nowSeconds = Math.floor(Date.now() / 1000);
  const writes = [...items, auditWrite(audit)];
  if (operation) {
    writes.push({ Put: {
      TableName: requireEnv('IDEMPOTENCY_KEYS_TABLE'),
      Item: { ...identity(operation), operation: operation.operation, responseBody: JSON.stringify(result), statusCode: 200, createdAt: audit.timestamp, ttl: nowSeconds + 86400 },
      ConditionExpression: 'attribute_not_exists(idempotencyKey) OR #ttl <= :now',
      ExpressionAttributeNames: { '#ttl': 'ttl' },
      ExpressionAttributeValues: { ':now': nowSeconds },
    } });
  }
  if (writes.length > 100) throw new ConflictError('This operation exceeds the supported transaction size.');
  try {
    await getDynamoDbClient().send(new TransactWriteCommand({ TransactItems: writes }));
  } catch (error) {
    if (operation) {
      const previous = await readOperation<T>(operation);
      if (previous !== undefined) return previous;
    }
    if (isConditionalTransactionError(error)) {
      throw new ConflictError('The records or available stock changed. Refresh and try again.');
    }
    throw error;
  }
  await publishAuditEvent(audit);
  return result;
}
