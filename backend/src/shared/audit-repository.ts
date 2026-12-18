import { PutCommand, UpdateCommand, type TransactWriteCommandInput } from '@aws-sdk/lib-dynamodb';
import { EventBridgeClient, PutEventsCommand } from '@aws-sdk/client-eventbridge';
import { getDynamoDbClient } from './dynamodb';
import { getEnv, requireEnv } from './env';
import type { AuditLogEntry } from './audit';
import { NOTIFICATION_EVENT_TYPES } from '../modules/notifications/notifications.types';

const eventTypeFor = (entry: AuditLogEntry) => entry.action === 'NGO_REQUEST_CREATED' ? 'NGO_REQUEST_SUBMITTED' : entry.action;
const operationalEvents = new Set<string>([...NOTIFICATION_EVENT_TYPES, 'BATCH_CREATED', 'BATCH_COLLECTED', 'NGO_REQUEST_CANCELLED']);
const auditKey = (entry: AuditLogEntry) => ({ entityKey: entry.entityType + '#' + entry.entityId, timestampEventId: entry.timestamp + '#' + entry.auditId });

export function auditWrite(entry: AuditLogEntry): NonNullable<TransactWriteCommandInput['TransactItems']>[number] {
  return {
    Put: {
      TableName: requireEnv('AUDIT_LOGS_TABLE'),
      Item: {
        ...entry, ...auditKey(entry), performedBy: entry.actorId,
        ...(operationalEvents.has(eventTypeFor(entry)) ? { eventPending: true } : {}),
      },
    },
  };
}

export async function persistAudit(entry: AuditLogEntry): Promise<void> {
  await getDynamoDbClient().send(new PutCommand(auditWrite(entry).Put!));
}

/** The audit record also acts as a durable outbox for operational events. */
export async function publishAuditEvent(entry: AuditLogEntry): Promise<void> {
  const env = getEnv();
  const eventType = eventTypeFor(entry);
  if (!env.EVENT_BUS_NAME || !operationalEvents.has(eventType)) return;
  try {
    const client = new EventBridgeClient({ region: env.AWS_REGION });
    const result = await client.send(new PutEventsCommand({ Entries: [{
      EventBusName: env.EVENT_BUS_NAME, Source: 'blanket-run', DetailType: eventType,
      Detail: JSON.stringify({ eventId: entry.auditId, entityId: entry.entityId, occurredAt: entry.timestamp, metadata: entry.metadata }),
    }] }));
    if (result.FailedEntryCount) throw new Error('EventBridge did not accept the event.');
    await getDynamoDbClient().send(new UpdateCommand({
      TableName: requireEnv('AUDIT_LOGS_TABLE'), Key: auditKey(entry),
      UpdateExpression: 'SET eventPublishedAt = :now REMOVE eventPending',
      ConditionExpression: 'attribute_exists(entityKey)',
      ExpressionAttributeValues: { ':now': new Date().toISOString() },
    }));
  } catch {
    // Scheduled retries can republish an event if acknowledgment or delivery fails.
    // Consumers deduplicate using the immutable audit ID.
    console.error('Event publication pending for audit', entry.auditId);
  }
}
