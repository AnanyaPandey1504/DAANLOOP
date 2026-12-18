import { PutCommand, UpdateCommand, type TransactWriteCommandInput } from '@aws-sdk/lib-dynamodb';
import { EventBridgeClient, PutEventsCommand } from '@aws-sdk/client-eventbridge';
import { getDynamoDbClient } from './dynamodb';
import { getEnv, requireEnv } from './env';
import type { AuditLogEntry } from './audit';
import { NOTIFICATION_EVENT_TYPES } from '../modules/notifications/notifications.types';

const eventTypeFor = (entry: AuditLogEntry) => entry.action === 'NGO_REQUEST_CREATED' ? 'NGO_REQUEST_SUBMITTED' : entry.action;
const operationalEvents = new Set<string>([...NOTIFICATION_EVENT_TYPES, 'BATCH_CREATED', 'BATCH_COLLECTED', 'NGO_REQUEST_CANCELLED']);
const auditKey = (entry: AuditLogEntry) => ({ entityKey: entry.entityType + '#' + entry.entityId, timestampEventId: entry.timestamp + '#' + entry.auditId });

let eventBridgeClient: EventBridgeClient | undefined;
function getEventBridgeClient(region: string): EventBridgeClient {
  if (!eventBridgeClient) {
    eventBridgeClient = new EventBridgeClient({ region });
  }
  return eventBridgeClient;
}

export function auditWrite(entry: AuditLogEntry): NonNullable<TransactWriteCommandInput['TransactItems']>[number] {
  const hasEventBus = Boolean(getEnv().EVENT_BUS_NAME);
  return {
    Put: {
      TableName: requireEnv('AUDIT_LOGS_TABLE'),
      Item: {
        ...entry, ...auditKey(entry), performedBy: entry.actorId,
        ...(hasEventBus && operationalEvents.has(eventTypeFor(entry)) ? { eventPending: true } : {}),
      },
    },
  };
}

export async function persistAudit(entry: AuditLogEntry): Promise<void> {
  await getDynamoDbClient().send(new PutCommand(auditWrite(entry).Put!));
}

const MAX_OUTBOX_RETRIES = 10;

/** The audit record also acts as a durable outbox for operational events. */
export async function publishAuditEvent(entry: AuditLogEntry & { eventRetryCount?: number }): Promise<void> {
  const env = getEnv();
  const eventType = eventTypeFor(entry);
  if (!env.EVENT_BUS_NAME || !operationalEvents.has(eventType)) return;
  try {
    const client = getEventBridgeClient(env.AWS_REGION);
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
    // Cap retries so a permanently failing entry does not scan forever.
    const nextAttempt = (entry.eventRetryCount ?? 0) + 1;
    const exhausted = nextAttempt >= MAX_OUTBOX_RETRIES;
    await getDynamoDbClient().send(new UpdateCommand({
      TableName: requireEnv('AUDIT_LOGS_TABLE'), Key: auditKey(entry),
      UpdateExpression: exhausted
        ? 'SET eventRetryCount = :count, eventFailedAt = :now REMOVE eventPending'
        : 'SET eventRetryCount = :count',
      ConditionExpression: 'attribute_exists(entityKey)',
      ExpressionAttributeValues: exhausted
        ? { ':count': nextAttempt, ':now': new Date().toISOString() }
        : { ':count': nextAttempt },
    })).catch(() => {});
    console.error(exhausted ? 'Outbox event exhausted retries for audit' : 'Event publication pending for audit', entry.auditId);
  }
}
