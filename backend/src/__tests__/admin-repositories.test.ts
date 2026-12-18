import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as dynamodbModule from '../shared/dynamodb';
import { AdminDashboardRepository } from '../modules/admin/dashboard/dashboard.repository';
import { AdminNgosRepository } from '../modules/admin/ngos/admin-ngos.repository';
import { AdminVolunteersRepository } from '../modules/admin/volunteers/admin-volunteers.repository';

describe('Admin Repositories (Mocked DocumentClient)', () => {
  const sendMock = vi.fn();

  beforeEach(() => {
    process.env.NGO_REQUESTS_TABLE = 'NgoRequestsTest';
    process.env.DELIVERIES_TABLE = 'DeliveriesTest';
    sendMock.mockReset();
    vi.spyOn(dynamodbModule, 'getDynamoDbClient').mockReturnValue({
      send: sendMock,
    } as never);
  });

  it('AdminDashboardRepository.countNgoRequestsByStatus queries StatusIndex and handles empty/errors', async () => {
    const repo = new AdminDashboardRepository();
    sendMock.mockResolvedValueOnce({ Count: 7 }).mockResolvedValueOnce({});

    await expect(repo.countNgoRequestsByStatus('PENDING')).resolves.toBe(7);
    const cmdInput = (sendMock.mock.calls[0][0] as { input: Record<string, unknown> })
      .input;
    expect(cmdInput.TableName).toBe('NgoRequestsTest');
    expect(cmdInput.IndexName).toBe('StatusIndex');
    expect(cmdInput.Select).toBe('COUNT');
    expect(cmdInput.ExpressionAttributeValues).toEqual({ ':status': 'PENDING' });

    await expect(repo.countNgoRequestsByStatus('REJECTED')).resolves.toBe(0);

    sendMock.mockRejectedValueOnce(new Error('DDB query error'));
    await expect(repo.countNgoRequestsByStatus('APPROVED')).rejects.toThrow(
      'DDB query error'
    );
  });

  it('AdminDashboardRepository.countDeliveries paginates ScanCommand and aggregates statuses', async () => {
    const repo = new AdminDashboardRepository();
    sendMock
      .mockResolvedValueOnce({
        Items: [{ status: 'ASSIGNED' }, { status: 'DELIVERED' }],
        LastEvaluatedKey: { deliveryId: 'DEL-2' },
      })
      .mockResolvedValueOnce({
        Items: [{ status: 'IN_TRANSIT' }, { status: 'DISCREPANCY' }],
      });

    const counts = await repo.countDeliveries();
    expect(counts).toEqual({ active: 3, completed: 1 });
    expect(
      (sendMock.mock.calls[1][0] as { input: { ExclusiveStartKey?: unknown } }).input
        .ExclusiveStartKey
    ).toEqual({ deliveryId: 'DEL-2' });

    sendMock.mockResolvedValueOnce({ Items: [] });
    await expect(repo.countDeliveries()).resolves.toEqual({
      active: 0,
      completed: 0,
    });
  });

  it('AdminVolunteersRepository.getDeliveryActivity queries VolunteerDeliveryIndex across pages', async () => {
    const repo = new AdminVolunteersRepository();
    sendMock
      .mockResolvedValueOnce({
        Items: [{ status: 'DELIVERED', createdAt: '2026-12-18T12:00:00.000Z' }],
        LastEvaluatedKey: { deliveryId: 'DEL-1' },
      })
      .mockResolvedValueOnce({
        Items: [{ status: 'IN_TRANSIT', createdAt: '2026-12-18T10:00:00.000Z' }],
      });

    const activity = await repo.getDeliveryActivity('vol-1');
    expect(activity).toEqual({
      assignedDeliveriesCount: 2,
      completedDeliveriesCount: 1,
      lastDeliveryAt: '2026-12-18T12:00:00.000Z',
    });
    expect(
      (sendMock.mock.calls[0][0] as { input: { IndexName?: string } }).input
        .IndexName
    ).toBe('VolunteerDeliveryIndex');
    expect(
      (sendMock.mock.calls[1][0] as { input: { ExclusiveStartKey?: unknown } }).input
        .ExclusiveStartKey
    ).toEqual({ deliveryId: 'DEL-1' });

    sendMock.mockResolvedValueOnce({ Items: [] });
    await expect(repo.getDeliveryActivity('vol-empty')).resolves.toEqual({
      assignedDeliveriesCount: 0,
      completedDeliveriesCount: 0,
    });
  });

  it('AdminNgosRepository queries NgoIndex and NgoDeliveryIndex across pages', async () => {
    const repo = new AdminNgosRepository();
    sendMock
      .mockResolvedValueOnce({
        Items: [
          { status: 'PENDING', requestedAt: '2026-12-18T12:00:00.000Z' },
          { status: 'APPROVED', requestedAt: '2026-12-18T11:00:00.000Z' },
        ],
        LastEvaluatedKey: { requestId: 'REQ-2' },
      })
      .mockResolvedValueOnce({
        Items: [
          { status: 'PARTIALLY_APPROVED', requestedAt: '2026-12-18T10:00:00.000Z' },
          { status: 'REJECTED', requestedAt: '2026-12-18T09:00:00.000Z' },
        ],
      });

    const reqActivity = await repo.getRequestActivity('ngo-1');
    expect(reqActivity).toEqual({
      totalRequests: 4,
      pendingRequests: 1,
      approvedRequests: 1,
      partiallyApprovedRequests: 1,
      rejectedRequests: 1,
      lastRequestedAt: '2026-12-18T12:00:00.000Z',
    });
    expect(
      (sendMock.mock.calls[0][0] as { input: { IndexName?: string } }).input
        .IndexName
    ).toBe('NgoIndex');

    sendMock
      .mockResolvedValueOnce({
        Items: [{ status: 'DELIVERED', createdAt: '2026-12-18T13:00:00.000Z' }],
        LastEvaluatedKey: { deliveryId: 'DEL-1' },
      })
      .mockResolvedValueOnce({
        Items: [{ status: 'ASSIGNED', createdAt: '2026-12-18T11:00:00.000Z' }],
      });

    const delActivity = await repo.getDeliveryActivity('ngo-1');
    expect(delActivity).toEqual({
      activeDeliveries: 1,
      completedDeliveries: 1,
      lastDeliveryAt: '2026-12-18T13:00:00.000Z',
    });
    expect(
      (sendMock.mock.calls[2][0] as { input: { IndexName?: string } }).input
        .IndexName
    ).toBe('NgoDeliveryIndex');
  });
});
