import type { EventBridgeClient } from '@aws-sdk/client-eventbridge';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  EventBridgePublisher,
  type EventPublisher,
} from '../shared/event-publisher';
import { AdminRequestsService } from '../modules/admin-requests/admin-requests.service';
import type { InventoryReservationService } from '../modules/admin-requests/inventory-reservation.interface';
import type { DeliveriesRepository } from '../modules/deliveries/deliveries.repository';
import { DeliveriesService } from '../modules/deliveries/deliveries.service';
import type { DeliveryRecord } from '../modules/deliveries/deliveries.types';
import type { InventoryDeliveryService } from '../modules/deliveries/inventory-delivery.interface';
import { MockInventoryService } from '../modules/inventory/mock-inventory.service';
import type { NgoRequestsRepository } from '../modules/ngo-requests/ngo-requests.repository';
import { NgoRequestsService } from '../modules/ngo-requests/ngo-requests.service';
import type { NgoRequestRecord } from '../modules/ngo-requests/ngo-requests.types';

describe('EventBridgePublisher', () => {
  beforeEach(() => {
    process.env.EVENT_BUS_NAME = 'blanket-run-events-test';
  });

  it('publishes PutEventsCommand and throws when FailedEntryCount > 0', async () => {
    const sendMock = vi
      .fn()
      .mockResolvedValueOnce({ FailedEntryCount: 0, Entries: [{ EventId: '1' }] })
      .mockResolvedValueOnce({
        FailedEntryCount: 1,
        Entries: [{ ErrorCode: 'InternalFailure', ErrorMessage: 'Rejected' }],
      });

    const publisher = new EventBridgePublisher({
      send: sendMock,
    } as unknown as EventBridgeClient);

    await publisher.publish({
      detailType: 'NGO_REQUEST_SUBMITTED',
      entityId: 'REQ-1',
      occurredAt: '2026-12-18T10:00:00.000Z',
    });
    expect(sendMock).toHaveBeenCalledTimes(1);

    await expect(
      publisher.publish({
        detailType: 'NGO_REQUEST_SUBMITTED',
        entityId: 'REQ-1',
        occurredAt: '2026-12-18T10:00:00.000Z',
      })
    ).rejects.toThrow('EventBridge PutEvents failed: InternalFailure - Rejected');

    delete process.env.EVENT_BUS_NAME;
    await expect(
      publisher.publish({
        detailType: 'NGO_REQUEST_SUBMITTED',
        entityId: 'REQ-1',
        occurredAt: '2026-12-18T10:00:00.000Z',
      })
    ).rejects.toThrow('Missing required environment variable: EVENT_BUS_NAME');
  });

  it('does not fail committed business write when post-commit EventBridge publish rejects', async () => {
    const failingPublisher: EventPublisher = {
      publish: vi.fn().mockRejectedValue(new Error('EventBridge unavailable')),
    };
    const createRequest = vi.fn().mockResolvedValue(undefined);
    const repo = { createRequest } as unknown as NgoRequestsRepository;
    const service = new NgoRequestsService(
      repo,
      new MockInventoryService(),
      failingPublisher
    );

    const res = await service.createRequest('ngo-1', {
      requestedItems: [{ category: 'BLANKETS', quantity: 5 }],
    });

    expect(res.request.status).toBe('PENDING');
    expect(createRequest).toHaveBeenCalledTimes(1);
    expect(failingPublisher.publish).toHaveBeenCalledTimes(1);
  });
});

describe('Service Event Publishing', () => {
  it('publishes NGO_REQUEST_SUBMITTED only after createRequest succeeds', async () => {
    const publish = vi.fn().mockResolvedValue(undefined);
    const publisher: EventPublisher = { publish };

    const okRepo = {
      createRequest: vi.fn().mockResolvedValue(undefined),
    } as unknown as NgoRequestsRepository;
    const okService = new NgoRequestsService(
      okRepo,
      new MockInventoryService(),
      publisher
    );

    const res = await okService.createRequest('ngo-1', {
      requestedItems: [{ category: 'BLANKETS', quantity: 5 }],
    });
    expect(publish).toHaveBeenCalledWith(
      expect.objectContaining({
        detailType: 'NGO_REQUEST_SUBMITTED',
        entityId: res.request.requestId,
      })
    );

    publish.mockClear();
    const failRepo = {
      createRequest: vi.fn().mockRejectedValue(new Error('DDB error')),
    } as unknown as NgoRequestsRepository;
    await expect(
      new NgoRequestsService(failRepo, new MockInventoryService(), publisher).createRequest(
        'ngo-1',
        { requestedItems: [{ category: 'BLANKETS', quantity: 5 }] }
      )
    ).rejects.toThrow('DDB error');
    expect(publish).not.toHaveBeenCalled();
  });

  it('publishes NGO_REQUEST_APPROVED, PARTIALLY_APPROVED, and REJECTED', async () => {
    const publish = vi.fn().mockResolvedValue(undefined);
    const publisher: EventPublisher = { publish };

    const pending: NgoRequestRecord = {
      requestId: 'REQ-1',
      ngoId: 'ngo-1',
      requestedItems: [{ category: 'BLANKETS', quantity: 10 }],
      urgent: false,
      status: 'PENDING',
      requestedAt: '2026-12-18T10:00:00.000Z',
    };
    const allocations = [
      { category: 'BLANKETS', locationId: 'LOC-01', quantity: 10 },
    ];
    const partialAllocations = [
      { category: 'BLANKETS', locationId: 'LOC-01', quantity: 5 },
    ];

    const resService: InventoryReservationService = {
      reserveStock: vi
        .fn()
        .mockResolvedValueOnce(allocations)
        .mockResolvedValueOnce(partialAllocations),
    };

    const repo = {
      getRequestById: vi.fn().mockResolvedValue(pending),
      approvePendingRequest: vi
        .fn()
        .mockResolvedValueOnce({ ...pending, status: 'APPROVED' })
        .mockResolvedValueOnce({ ...pending, status: 'PARTIALLY_APPROVED' }),
      rejectPendingRequest: vi
        .fn()
        .mockResolvedValueOnce({ ...pending, status: 'REJECTED' }),
    } as unknown as NgoRequestsRepository;

    const adminService = new AdminRequestsService(repo, resService, publisher);

    await adminService.approveRequest('admin-1', 'REQ-1', {
      approvedItems: [{ category: 'BLANKETS', quantity: 10 }],
      allocations,
    });
    expect(publish).toHaveBeenLastCalledWith(
      expect.objectContaining({
        detailType: 'NGO_REQUEST_APPROVED',
        entityId: 'REQ-1',
      })
    );

    await adminService.approveRequest('admin-1', 'REQ-1', {
      approvedItems: [{ category: 'BLANKETS', quantity: 5 }],
      allocations: partialAllocations,
    });
    expect(publish).toHaveBeenLastCalledWith(
      expect.objectContaining({
        detailType: 'NGO_REQUEST_PARTIALLY_APPROVED',
        entityId: 'REQ-1',
      })
    );

    await adminService.rejectRequest('admin-1', 'REQ-1', 'No stock');
    expect(publish).toHaveBeenLastCalledWith(
      expect.objectContaining({
        detailType: 'NGO_REQUEST_REJECTED',
        entityId: 'REQ-1',
      })
    );
  });

  it('publishes all 5 delivery events after successful transitions', async () => {
    const publish = vi.fn().mockResolvedValue(undefined);
    const publisher: EventPublisher = { publish };

    const base: DeliveryRecord = {
      deliveryId: 'DEL-1',
      requestId: 'REQ-1',
      ngoId: 'ngo-1',
      status: 'PENDING_ASSIGNMENT',
      approvedItems: [{ category: 'BLANKETS', quantity: 10 }],
      reservedAllocations: [
        { category: 'BLANKETS', locationId: 'LOC-01', quantity: 10 },
      ],
      createdAt: '2026-12-18T10:00:00.000Z',
      updatedAt: '2026-12-18T10:00:00.000Z',
    };
    const assigned: DeliveryRecord = {
      ...base,
      status: 'ASSIGNED',
      assignedVolunteerId: 'vol-1',
    };
    const pickedUp: DeliveryRecord = { ...assigned, status: 'PICKED_UP' };
    const inTransit: DeliveryRecord = { ...pickedUp, status: 'IN_TRANSIT' };
    const delivered: DeliveryRecord = { ...inTransit, status: 'DELIVERED' };
    const discrepancy: DeliveryRecord = { ...inTransit, status: 'DISCREPANCY' };

    const invService: InventoryDeliveryService = {
      markPickedUp: vi.fn().mockResolvedValue(undefined),
      markInTransit: vi.fn().mockResolvedValue(undefined),
      confirmDelivered: vi.fn().mockResolvedValue(undefined),
      recordDiscrepancy: vi.fn().mockResolvedValue(undefined),
    };

    const repo = {
      getDeliveryById: vi
        .fn()
        .mockResolvedValueOnce(base)
        .mockResolvedValueOnce(assigned)
        .mockResolvedValueOnce(pickedUp)
        .mockResolvedValueOnce(inTransit)
        .mockResolvedValueOnce(inTransit),
      assignVolunteer: vi.fn().mockResolvedValue(assigned),
      markPickedUp: vi.fn().mockResolvedValue(pickedUp),
      markInTransit: vi.fn().mockResolvedValue(inTransit),
      markDelivered: vi.fn().mockResolvedValue(delivered),
      markDiscrepancy: vi.fn().mockResolvedValue(discrepancy),
    } as unknown as DeliveriesRepository;

    const service = new DeliveriesService(
      repo,
      {} as NgoRequestsRepository,
      invService,
      publisher
    );

    await service.assignVolunteer('admin-1', 'DEL-1', 'vol-1');
    await service.pickupDelivery('vol-1', 'DEL-1');
    await service.dispatchDelivery('vol-1', 'DEL-1');
    await service.confirmDelivery('ngo-1', 'DEL-1');
    await service.reportDiscrepancy('ngo-1', 'DEL-1', {
      reason: 'Shortage',
      items: [
        {
          locationId: 'LOC-01',
          category: 'BLANKETS',
          receivedQuantity: 8,
          missingQuantity: 2,
        },
      ],
    });

    const publishedTypes = publish.mock.calls.map((c) => c[0].detailType);
    expect(publishedTypes).toEqual([
      'DELIVERY_ASSIGNED',
      'DELIVERY_PICKED_UP',
      'DELIVERY_DISPATCHED',
      'DELIVERY_CONFIRMED',
      'DELIVERY_DISCREPANCY_REPORTED',
    ]);
  });
});
