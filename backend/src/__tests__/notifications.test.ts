import { describe, expect, it, vi } from 'vitest';
import { NotFoundError, ValidationError } from '../shared/errors';
import type { DeliveriesRepository } from '../modules/deliveries/deliveries.repository';
import type { NgoRequestsRepository } from '../modules/ngo-requests/ngo-requests.repository';
import { NotificationEventsService } from '../modules/notifications/notification-events.service';
import type { NotificationsRepository } from '../modules/notifications/notifications.repository';
import { NotificationsService } from '../modules/notifications/notifications.service';
import type { NotificationRecord } from '../modules/notifications/notifications.types';

describe('NotificationsService', () => {
  it('lists notifications and rejects foreign pagination cursors', async () => {
    const repo = {
      listNotifications: vi.fn().mockResolvedValue({ items: [] }),
    } as unknown as NotificationsRepository;

    const service = new NotificationsService(repo);
    const res = await service.listForUser('user-1', { limit: 20 });
    expect(res.items).toEqual([]);

    const foreignCursor = Buffer.from(
      JSON.stringify({ recipientUserId: 'user-other', sk: '2026-01-01#NTF-1' })
    ).toString('base64url');

    await expect(
      service.listForUser('user-1', { limit: 20, nextToken: foreignCursor })
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('marks own notification as read and throws 404 for missing/foreign', async () => {
    const readRecord: NotificationRecord = {
      recipientUserId: 'user-1',
      sk: '2026-12-18T10:00:00.000Z#NTF-1',
      notificationId: 'NTF-1',
      recipientRole: 'NGO',
      eventType: 'NGO_REQUEST_APPROVED',
      title: 'Approved',
      message: 'Approved',
      relatedEntityType: 'NGO_REQUEST',
      relatedEntityId: 'REQ-1',
      deduplicationKey: 'evt-1#user-1',
      isRead: true,
      createdAt: '2026-12-18T10:00:00.000Z',
      readAt: '2026-12-18T10:05:00.000Z',
    };

    const repo = {
      markNotificationRead: vi
        .fn()
        .mockResolvedValueOnce(readRecord)
        .mockRejectedValueOnce(new NotFoundError('Notification not found')),
    } as unknown as NotificationsRepository;

    const service = new NotificationsService(repo);
    const res = await service.markAsRead('user-1', 'NTF-1');
    expect(res.notification.isRead).toBe(true);
    expect(res.auditLog.action).toBe('NOTIFICATION_MARKED_READ');

    await expect(service.markAsRead('user-1', 'NTF-OTHER')).rejects.toBeInstanceOf(
      NotFoundError
    );
  });
});

describe('NotificationEventsService', () => {
  it('ignores unknown event types safely', async () => {
    const service = new NotificationEventsService(
      {} as NotificationsRepository,
      {} as NgoRequestsRepository,
      {} as DeliveriesRepository
    );

    const res = await service.processEventBridgeEvent(
      'evt-1',
      'UNKNOWN_EVENT',
      { entityId: 'REQ-1' }
    );
    expect(res.processed).toBe(false);
    expect(res.createdCount).toBe(0);
  });

  it('creates idempotent notification for NGO_REQUEST_APPROVED and propagates DDB errors', async () => {
    const notifRepo = {
      createNotificationIdempotent: vi
        .fn()
        .mockResolvedValueOnce(true)
        .mockResolvedValueOnce(false)
        .mockRejectedValueOnce(new Error('Transient DDB error')),
    } as unknown as NotificationsRepository;

    const requestsRepo = {
      getRequestById: vi.fn().mockResolvedValue({
        requestId: 'REQ-1',
        ngoId: 'ngo-1',
      }),
    } as unknown as NgoRequestsRepository;

    const service = new NotificationEventsService(
      notifRepo,
      requestsRepo,
      {} as DeliveriesRepository
    );

    const first = await service.processEventBridgeEvent(
      'evt-100',
      'NGO_REQUEST_APPROVED',
      { entityId: 'REQ-1' }
    );
    expect(first).toEqual({ processed: true, createdCount: 1 });

    const duplicate = await service.processEventBridgeEvent(
      'evt-100',
      'NGO_REQUEST_APPROVED',
      { entityId: 'REQ-1' }
    );
    expect(duplicate).toEqual({ processed: true, createdCount: 0 });

    await expect(
      service.processEventBridgeEvent('evt-101', 'NGO_REQUEST_APPROVED', {
        entityId: 'REQ-1',
      })
    ).rejects.toThrow('Transient DDB error');
  });
});
