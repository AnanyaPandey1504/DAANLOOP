import { ScanCommand } from '@aws-sdk/lib-dynamodb';
import { getDynamoDbClient } from '../../shared/dynamodb';
import { requireEnv } from '../../shared/env';
import { publishAuditEvent } from '../../shared/audit-repository';
import type { AuditLogEntry } from '../../shared/audit';

/** Scheduled EventBridge invocation retries durable outbox entries. */
export async function handler() {
  let cursor: Record<string, unknown> | undefined;
  let attempted = 0;
  do {
    const page = await getDynamoDbClient().send(new ScanCommand({
      TableName: requireEnv('AUDIT_LOGS_TABLE'), FilterExpression: 'eventPending = :pending',
      ExpressionAttributeValues: { ':pending': true }, Limit: 100, ExclusiveStartKey: cursor,
    }));
    for (const item of page.Items ?? []) {
      await publishAuditEvent(item as AuditLogEntry);
      attempted++;
    }
    cursor = page.LastEvaluatedKey;
  } while (cursor && attempted < 100);
  return { attempted };
}
