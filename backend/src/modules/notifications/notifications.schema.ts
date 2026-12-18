
import { z } from 'zod';
import { NOTIFICATION_EVENT_TYPES } from './notifications.types';

export const listNotificationsQuerySchema = z.object({
  limit: z.coerce
    .number()
    .int('limit must be an integer')
    .min(1, 'limit must be at least 1')
    .max(100, 'limit cannot exceed 100')
    .optional()
    .default(20),

  nextToken: z
    .string()
    .trim()
    .min(1, 'nextToken cannot be empty')
    .max(512, 'nextToken is too large')
    .optional(),
});

export const notificationIdParamSchema = z.object({
  id: z.string().trim().min(1, 'Notification ID is required'),
});

export const notificationEventTypeSchema = z.enum(NOTIFICATION_EVENT_TYPES);

export const domainNotificationEventDetailSchema = z.object({
  entityId: z.string().trim().min(1, 'entityId is required'),
  occurredAt: z.string().trim().optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

export type ListNotificationsQuery = z.infer<
  typeof listNotificationsQuerySchema
>;
