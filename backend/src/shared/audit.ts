import { PutCommand } from '@aws-sdk/lib-dynamodb';
import { randomUUID } from 'crypto';
import type { UserRole } from './auth';
import { getDynamoDbClient } from './dynamodb';
import { requireEnv } from './env';

export type AuditActorRole = UserRole | 'ANONYMOUS_DONOR' | 'SYSTEM';

/**
 * Matches the AuditLogs table schema in docs/database.md.
 * Persistence is deferred until shared AuditLogs conventions are confirmed with Members 1 & 2.
 */
export interface AuditLogEntry {
  auditId: string;
  entityType: string;
  entityId: string;
  action: string;
  actorId: string;
  actorRole: AuditActorRole;
  timestamp: string;
  metadata?: Record<string, unknown>;
}

export interface BuildAuditLogInput {
  entityType: string;
  entityId: string;
  action: string;
  actorId: string;
  actorRole: AuditActorRole;
  metadata?: Record<string, unknown>;
}

/**
 * Builds a standardized AuditLogEntry item ready for future DynamoDB persistence.
 */
export function buildAuditLogItem(input: BuildAuditLogInput): AuditLogEntry {
  return {
    auditId: `AUD-${randomUUID()}`,
    entityType: input.entityType,
    entityId: input.entityId,
    action: input.action,
    actorId: input.actorId,
    actorRole: input.actorRole,
    timestamp: new Date().toISOString(),
    ...(input.metadata !== undefined ? { metadata: input.metadata } : {}),
  };
}

export interface AuditLogsRepository {
  writeAuditLog(entry: AuditLogEntry): Promise<void>;
}

export class DynamoDBAuditLogsRepository implements AuditLogsRepository {
  async writeAuditLog(entry: AuditLogEntry): Promise<void> {
    const tableName = requireEnv('AUDIT_LOGS_TABLE');
    const client = getDynamoDbClient();

    await client.send(
      new PutCommand({
        TableName: tableName,
        Item: entry,
        ConditionExpression: 'attribute_not_exists(auditId)',
      })
    );
  }
}

/**
 * Persists an audit record after a business operation has already committed.
 * Logs failures without failing the committed operation, preventing client
 * retries from hitting 409 conflicts or re-running operations.
 */
export async function writeAuditLogSafely(
  repository: AuditLogsRepository | undefined,
  entry: AuditLogEntry
): Promise<void> {
  if (!repository) {
    return;
  }
  try {
    await repository.writeAuditLog(entry);
  } catch (err) {
    console.error('Post-commit AuditLogs write failed:', {
      auditId: entry.auditId,
      entityType: entry.entityType,
      entityId: entry.entityId,
      action: entry.action,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
