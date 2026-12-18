import { z } from 'zod';
import {
  buildAuditLogItem,
  writeAuditLogSafely,
  type AuditLogsRepository,
} from '../../shared/audit';
import { ValidationError } from '../../shared/errors';
import type { ListNotificationsQuery } from './notifications.schema';
import type { NotificationsRepository } from './notifications.repository';
import type {
  ListNotificationsResult,
  MarkNotificationReadResult,
} from './notifications.types';

const cursorSchema = z.object({
  recipientUserId: z.string().min(1),
  sk: z.string().min(1),
});

function decodeCursor(
  token: string,
  expectedUserId: string
): Record<string, unknown> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(token, 'base64url').toString('utf8'));
  } catch {
    throw new ValidationError('Invalid pagination cursor');
  }

  const result = cursorSchema.safeParse(parsed);
  if (!result.success || result.data.recipientUserId !== expectedUserId) {
    throw new ValidationError('Invalid pagination cursor');
  }

  return result.data;
}

function encodeCursor(key: Record<string, unknown>): string {
  return Buffer.from(JSON.stringify(key), 'utf8').toString('base64url');
}

export class NotificationsService {
  constructor(
    private readonly repository: NotificationsRepository,
    private readonly auditLogsRepository?: AuditLogsRepository
  ) {}

  async listForUser(
    userId: string,
    query: ListNotificationsQuery
  ): Promise<ListNotificationsResult> {
    const exclusiveStartKey = query.nextToken
      ? decodeCursor(query.nextToken, userId)
      : undefined;

    const page = await this.repository.listNotifications(
      userId,
      query.limit,
      exclusiveStartKey
    );

    return {
      items: page.items,
      ...(page.lastEvaluatedKey
        ? { nextToken: encodeCursor(page.lastEvaluatedKey) }
        : {}),
    };
  }

  async markAsRead(
    userId: string,
    notificationId: string
  ): Promise<MarkNotificationReadResult> {
    const readAt = new Date().toISOString();
    const notification = await this.repository.markNotificationRead(
      userId,
      notificationId,
      readAt
    );

    const auditLog = buildAuditLogItem({
      entityType: 'NOTIFICATION',
      entityId: notification.notificationId,
      action: 'NOTIFICATION_MARKED_READ',
      actorId: userId,
      actorRole: notification.recipientRole,
      metadata: { readAt: notification.readAt },
    });
    await writeAuditLogSafely(this.auditLogsRepository, auditLog);

    return { notification, auditLog };
  }
}
