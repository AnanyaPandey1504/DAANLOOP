import { randomUUID } from 'crypto';
import type { UserRole } from './auth';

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
