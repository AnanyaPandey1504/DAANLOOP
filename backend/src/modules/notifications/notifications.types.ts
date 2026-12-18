
import type { AuditLogEntry } from '../../shared/audit';

export type NotificationRecipientRole = 'ADMIN' | 'VOLUNTEER' | 'NGO';

export const NOTIFICATION_EVENT_TYPES = [
  'DONATION_SUBMITTED',
  'BATCH_ASSIGNED',
  'BATCH_VERIFIED',
  'NGO_REQUEST_SUBMITTED',
  'NGO_REQUEST_APPROVED',
  'NGO_REQUEST_PARTIALLY_APPROVED',
  'NGO_REQUEST_REJECTED',
  'DELIVERY_ASSIGNED',
  'DELIVERY_PICKED_UP',
  'DELIVERY_DISPATCHED',
  'DELIVERY_CONFIRMED',
  'DELIVERY_DISCREPANCY_REPORTED',
] as const;

export type NotificationEventType = (typeof NOTIFICATION_EVENT_TYPES)[number];

export type RelatedEntityType =
  | 'NGO_REQUEST'
  | 'DELIVERY'
  | 'DONATION'
  | 'COLLECTION_BATCH';

export interface NotificationRecord {
  recipientUserId: string;
  sk: string;
  notificationId: string;
  recipientRole: NotificationRecipientRole;
  eventType: NotificationEventType;
  title: string;
  message: string;
  relatedEntityType: RelatedEntityType;
  relatedEntityId: string;
  deduplicationKey: string;
  isRead: boolean;
  createdAt: string;
  readAt?: string;
}

export interface ListNotificationsResult {
  items: NotificationRecord[];
  nextToken?: string;
}

export interface MarkNotificationReadResult {
  notification: NotificationRecord;
  auditLog: AuditLogEntry;
}

export interface DomainNotificationEventDetail {
  entityId: string;
  occurredAt?: string;
  metadata?: Record<string, unknown>;
}

export interface AdminRecipientResolver {
  getAdminUserIds(): Promise<string[]>;
  getVolunteerUserIds?(): Promise<string[]>;
}
