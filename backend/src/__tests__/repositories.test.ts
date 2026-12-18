import {
  ConditionalCheckFailedException,
  TransactionCanceledException,
} from '@aws-sdk/client-dynamodb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ConflictError, NotFoundError } from '../shared/errors';
import * as dynamodbModule from '../shared/dynamodb';
import { DeliveriesRepository } from '../modules/deliveries/deliveries.repository';
import { NgoRequestsRepository } from '../modules/ngo-requests/ngo-requests.repository';
import { NotificationsRepository } from '../modules/notifications/notifications.repository';

describe('DynamoDB Repositories (Mocked DocumentClient)', () => {
  const sendMock = vi.fn();

  beforeEach(() => {
    process.env.NGO_REQUESTS_TABLE = 'NgoRequestsTest';
    process.env.DELIVERIES_TABLE = 'DeliveriesTest';
    process.env.NOTIFICATIONS_TABLE = 'NotificationsTest';
    sendMock.mockReset();
    vi.spyOn(dynamodbModule, 'getDynamoDbClient').mockReturnValue({
      send: sendMock,
    } as never);
  });

  it('maps ConditionalCheckFailedException to 409 ConflictError in NgoRequestsRepository', async () => {
    const repo = new NgoRequestsRepository();
    sendMock.mockRejectedValueOnce(
      new ConditionalCheckFailedException({ message: 'failed', $metadata: {} })
    );

    await expect(
      repo.cancelPendingRequest('REQ-1', 'ngo-1', '2026-12-18T10:00:00.000Z')
    ).rejects.toBeInstanceOf(ConflictError);

    sendMock.mockRejectedValueOnce(
      new ConditionalCheckFailedException({ message: 'failed', $metadata: {} })
    );
    await expect(
      repo.approvePendingRequest({
        requestId: 'REQ-1',
        status: 'APPROVED',
        approvedItems: [{ category: 'BLANKETS', quantity: 5 }],
        reservedAllocations: [
          { category: 'BLANKETS', locationId: 'LOC-01', quantity: 5 },
        ],
        approvedAt: '2026-12-18T10:00:00.000Z',
        approvedBy: 'admin-1',
      })
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it('maps TransactionCanceledException to 409 ConflictError in DeliveriesRepository', async () => {
    const repo = new DeliveriesRepository();
    sendMock.mockRejectedValueOnce(
      new TransactionCanceledException({ message: 'canceled', $metadata: {} })
    );

    await expect(
      repo.createDeliveryForRequest({
        deliveryId: 'DEL-1',
        requestId: 'REQ-1',
        ngoId: 'ngo-1',
        status: 'PENDING_ASSIGNMENT',
        approvedItems: [{ category: 'BLANKETS', quantity: 5 }],
        reservedAllocations: [
          { category: 'BLANKETS', locationId: 'LOC-01', quantity: 5 },
        ],
        createdAt: '2026-12-18T10:00:00.000Z',
        updatedAt: '2026-12-18T10:00:00.000Z',
      })
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it('handles idempotent notification writes and missing markNotificationRead', async () => {
    const repo = new NotificationsRepository();
    sendMock.mockRejectedValueOnce(
      new TransactionCanceledException({ message: 'dup', $metadata: {} })
    );

    const created = await repo.createNotificationIdempotent(
      {
        recipientUserId: 'ngo-1',
        sk: '2026-12-18T10:00:00.000Z#NTF-1',
        notificationId: 'NTF-1',
        recipientRole: 'NGO',
        eventType: 'NGO_REQUEST_APPROVED',
        title: 'Approved',
        message: 'Approved',
        relatedEntityType: 'NGO_REQUEST',
        relatedEntityId: 'REQ-1',
        deduplicationKey: 'evt-1#ngo-1',
        isRead: false,
        createdAt: '2026-12-18T10:00:00.000Z',
      },
      'evt-1'
    );
    expect(created).toBe(false);

    sendMock.mockResolvedValueOnce({ Items: [] });
    await expect(
      repo.markNotificationRead('ngo-1', 'NTF-MISSING', '2026-12-18T10:05:00.000Z')
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});
