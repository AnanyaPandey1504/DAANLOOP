import { describe, expect, it, vi } from 'vitest';
import {
  ConflictError,
  ForbiddenError,
  InternalError,
  NotFoundError,
  ValidationError,
} from '../shared/errors';
import type { DeliveriesRepository } from '../modules/deliveries/deliveries.repository';
import { reportDiscrepancyBodySchema } from '../modules/deliveries/deliveries.schema';
import { DeliveriesService } from '../modules/deliveries/deliveries.service';
import type { DeliveryRecord } from '../modules/deliveries/deliveries.types';
import type { InventoryDeliveryService } from '../modules/deliveries/inventory-delivery.interface';
import type { NgoRequestsRepository } from '../modules/ngo-requests/ngo-requests.repository';
import type { NgoRequestRecord } from '../modules/ngo-requests/ngo-requests.types';

const approvedRequest: NgoRequestRecord = {
  requestId: 'REQ-1',
  ngoId: 'ngo-1',
  requestedItems: [{ category: 'BLANKETS', quantity: 10 }],
  approvedItems: [{ category: 'BLANKETS', quantity: 10 }],
  reservedAllocations: [
    { category: 'BLANKETS', locationId: 'LOC-01', quantity: 10 },
  ],
  urgent: false,
  status: 'APPROVED',
  requestedAt: '2026-12-18T10:00:00.000Z',
};

const baseDelivery: DeliveryRecord = {
  deliveryId: 'DEL-1',
  requestId: 'REQ-1',
  ngoId: 'ngo-1',
  status: 'PENDING_ASSIGNMENT',
  approvedItems: [{ category: 'BLANKETS', quantity: 10 }],
  reservedAllocations: [
    { category: 'BLANKETS', locationId: 'LOC-01', quantity: 10 },
  ],
  createdAt: '2026-12-18T10:05:00.000Z',
  updatedAt: '2026-12-18T10:05:00.000Z',
};

describe('DeliveriesService', () => {
  it('creates delivery from APPROVED request and blocks PENDING request', async () => {
    const deliveriesRepo = {
      createDeliveryForRequest: vi.fn().mockResolvedValue(undefined),
    } as unknown as DeliveriesRepository;
    const requestsRepo = {
      getRequestById: vi.fn().mockResolvedValue(approvedRequest),
    } as unknown as NgoRequestsRepository;

    const service = new DeliveriesService(deliveriesRepo, requestsRepo);
    const res = await service.createDelivery('admin-1', 'REQ-1');
    expect(res.delivery.status).toBe('PENDING_ASSIGNMENT');
    expect(res.delivery.ngoId).toBe('ngo-1');

    const pendingRepo = {
      getRequestById: vi
        .fn()
        .mockResolvedValue({ ...approvedRequest, status: 'PENDING' }),
    } as unknown as NgoRequestsRepository;
    await expect(
      new DeliveriesService(deliveriesRepo, pendingRepo).createDelivery(
        'admin-1',
        'REQ-1'
      )
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it('enforces volunteer assignment, ownership, and pickup/dispatch transitions', async () => {
    const assigned: DeliveryRecord = {
      ...baseDelivery,
      status: 'ASSIGNED',
      assignedVolunteerId: 'vol-1',
    };
    const pickedUp: DeliveryRecord = { ...assigned, status: 'PICKED_UP' };
    const inTransit: DeliveryRecord = { ...pickedUp, status: 'IN_TRANSIT' };

    const invService: InventoryDeliveryService = {
      markPickedUp: vi.fn().mockResolvedValue(undefined),
      markInTransit: vi.fn().mockResolvedValue(undefined),
      confirmDelivered: vi.fn().mockResolvedValue(undefined),
      recordDiscrepancy: vi.fn().mockResolvedValue(undefined),
    };

    const deliveriesRepo = {
      getDeliveryById: vi
        .fn()
        .mockResolvedValueOnce(baseDelivery)
        .mockResolvedValueOnce(assigned)
        .mockResolvedValueOnce(assigned)
        .mockResolvedValueOnce(pickedUp),
      assignVolunteer: vi.fn().mockResolvedValue(assigned),
      markPickedUp: vi.fn().mockResolvedValue(pickedUp),
      markInTransit: vi.fn().mockResolvedValue(inTransit),
    } as unknown as DeliveriesRepository;

    const service = new DeliveriesService(
      deliveriesRepo,
      {} as NgoRequestsRepository,
      invService
    );

    const assignRes = await service.assignVolunteer('admin-1', 'DEL-1', 'vol-1');
    expect(assignRes.delivery.status).toBe('ASSIGNED');

    await expect(service.pickupDelivery('vol-other', 'DEL-1')).rejects.toBeInstanceOf(
      ForbiddenError
    );

    const pickupRes = await service.pickupDelivery('vol-1', 'DEL-1');
    expect(pickupRes.delivery.status).toBe('PICKED_UP');
    expect(pickupRes.inventorySyncPending).toBe(false);
    expect(invService.markPickedUp).toHaveBeenCalledWith(
      assigned.reservedAllocations,
      'DEL-1'
    );

    const dispatchRes = await service.dispatchDelivery('vol-1', 'DEL-1');
    expect(dispatchRes.delivery.status).toBe('IN_TRANSIT');
    expect(invService.markInTransit).toHaveBeenCalledWith(
      pickedUp.reservedAllocations,
      'DEL-1'
    );
  });

  it('enforces NGO ownership, receipt confirmation, and discrepancy validation', async () => {
    const inTransit: DeliveryRecord = {
      ...baseDelivery,
      status: 'IN_TRANSIT',
      assignedVolunteerId: 'vol-1',
    };
    const delivered: DeliveryRecord = { ...inTransit, status: 'DELIVERED' };
    const discrepancy: DeliveryRecord = { ...inTransit, status: 'DISCREPANCY' };

    const deliveriesRepo = {
      getDeliveryById: vi.fn().mockResolvedValue(inTransit),
      markDelivered: vi.fn().mockResolvedValue(delivered),
      markDiscrepancy: vi.fn().mockResolvedValue(discrepancy),
    } as unknown as DeliveriesRepository;

    const invService: InventoryDeliveryService = {
      markPickedUp: vi.fn(),
      markInTransit: vi.fn(),
      confirmDelivered: vi.fn().mockResolvedValue(undefined),
      recordDiscrepancy: vi.fn().mockResolvedValue(undefined),
    };

    const service = new DeliveriesService(
      deliveriesRepo,
      {} as NgoRequestsRepository,
      invService
    );

    await expect(service.getNgoDelivery('ngo-other', 'DEL-1')).rejects.toBeInstanceOf(
      NotFoundError
    );

    const confirmRes = await service.confirmDelivery('ngo-1', 'DEL-1');
    expect(confirmRes.delivery.status).toBe('DELIVERED');
    expect(confirmRes.inventorySyncPending).toBe(false);
    expect(invService.confirmDelivered).toHaveBeenCalledWith(
      inTransit.reservedAllocations,
      'DEL-1'
    );

    await expect(
      service.reportDiscrepancy('ngo-1', 'DEL-1', {
        reason: 'Total mismatch',
        items: [
          {
            locationId: 'LOC-01',
            category: 'BLANKETS',
            receivedQuantity: 8,
            missingQuantity: 1,
          },
        ],
      })
    ).rejects.toBeInstanceOf(ValidationError);

    const discRes = await service.reportDiscrepancy('ngo-1', 'DEL-1', {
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
    expect(discRes.delivery.status).toBe('DISCREPANCY');
  });

  it('validates multi-location discrepancies, duplicate/missing/unknown allocations, and zero received', async () => {
    const multiLocDelivery: DeliveryRecord = {
      ...baseDelivery,
      status: 'IN_TRANSIT',
      assignedVolunteerId: 'vol-1',
      approvedItems: [{ category: 'BLANKETS', quantity: 15 }],
      reservedAllocations: [
        { locationId: 'LOC-01', category: 'BLANKETS', quantity: 10 },
        { locationId: 'LOC-02', category: 'BLANKETS', quantity: 5 },
      ],
    };

    const invService: InventoryDeliveryService = {
      markPickedUp: vi.fn(),
      markInTransit: vi.fn(),
      confirmDelivered: vi.fn(),
      recordDiscrepancy: vi.fn().mockResolvedValue(undefined),
    };

    const deliveriesRepo = {
      getDeliveryById: vi.fn().mockResolvedValue(multiLocDelivery),
      markDiscrepancy: vi
        .fn()
        .mockResolvedValue({ ...multiLocDelivery, status: 'DISCREPANCY' }),
    } as unknown as DeliveriesRepository;

    const service = new DeliveriesService(
      deliveriesRepo,
      {} as NgoRequestsRepository,
      invService
    );

    // Valid multi-location including zero received / full missing
    const validRes = await service.reportDiscrepancy('ngo-1', 'DEL-1', {
      reason: 'One batch lost in transit',
      items: [
        {
          locationId: 'LOC-01',
          category: 'BLANKETS',
          receivedQuantity: 10,
          missingQuantity: 0,
        },
        {
          locationId: 'LOC-02',
          category: 'BLANKETS',
          receivedQuantity: 0,
          missingQuantity: 5,
        },
      ],
    });
    expect(validRes.delivery.status).toBe('DISCREPANCY');
    expect(invService.recordDiscrepancy).toHaveBeenCalledWith(
      multiLocDelivery.reservedAllocations,
      [
        {
          locationId: 'LOC-01',
          category: 'BLANKETS',
          expectedQuantity: 10,
          receivedQuantity: 10,
          missingQuantity: 0,
        },
        {
          locationId: 'LOC-02',
          category: 'BLANKETS',
          expectedQuantity: 5,
          receivedQuantity: 0,
          missingQuantity: 5,
        },
      ],
      'DEL-1'
    );

    // Missing allocation entry
    await expect(
      service.reportDiscrepancy('ngo-1', 'DEL-1', {
        reason: 'Incomplete',
        items: [
          {
            locationId: 'LOC-01',
            category: 'BLANKETS',
            receivedQuantity: 8,
            missingQuantity: 2,
          },
        ],
      })
    ).rejects.toBeInstanceOf(ValidationError);

    // Unknown location/category entry
    await expect(
      service.reportDiscrepancy('ngo-1', 'DEL-1', {
        reason: 'Unknown',
        items: [
          {
            locationId: 'LOC-01',
            category: 'BLANKETS',
            receivedQuantity: 10,
            missingQuantity: 0,
          },
          {
            locationId: 'LOC-99',
            category: 'BLANKETS',
            receivedQuantity: 5,
            missingQuantity: 0,
          },
        ],
      })
    ).rejects.toBeInstanceOf(ValidationError);

    // Duplicate request pair rejected by schema and service
    expect(
      reportDiscrepancyBodySchema.safeParse({
        reason: 'Dup',
        items: [
          {
            locationId: 'LOC-01',
            category: 'BLANKETS',
            receivedQuantity: 5,
            missingQuantity: 5,
          },
          {
            locationId: 'LOC-01',
            category: 'BLANKETS',
            receivedQuantity: 5,
            missingQuantity: 5,
          },
        ],
      }).success
    ).toBe(false);

    // Duplicate stored reserved allocations rejected
    const dupStoredRepo = {
      getDeliveryById: vi.fn().mockResolvedValue({
        ...multiLocDelivery,
        reservedAllocations: [
          { locationId: 'LOC-01', category: 'BLANKETS', quantity: 5 },
          { locationId: 'LOC-01', category: 'BLANKETS', quantity: 5 },
        ],
      }),
    } as unknown as DeliveriesRepository;
    await expect(
      new DeliveriesService(
        dupStoredRepo,
        {} as NgoRequestsRepository,
        invService
      ).reportDiscrepancy(
        'ngo-1',
        'DEL-1',
        {
          reason: 'Dup stored',
          items: [
            {
              locationId: 'LOC-01',
              category: 'BLANKETS',
              receivedQuantity: 5,
              missingQuantity: 0,
            },
          ],
        }
      )
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('rejects mutations when InventoryDeliveryService is missing and supports retry after partial failure', async () => {
    const assigned: DeliveryRecord = {
      ...baseDelivery,
      status: 'ASSIGNED',
      assignedVolunteerId: 'vol-1',
    };
    const pickedUp: DeliveryRecord = { ...assigned, status: 'PICKED_UP' };

    const repoNoInv = {
      getDeliveryById: vi.fn().mockResolvedValue(assigned),
    } as unknown as DeliveriesRepository;

    await expect(
      new DeliveriesService(repoNoInv, {} as NgoRequestsRepository).pickupDelivery(
        'vol-1',
        'DEL-1'
      )
    ).rejects.toBeInstanceOf(InternalError);

    const invService: InventoryDeliveryService = {
      markPickedUp: vi.fn().mockResolvedValue(undefined),
      markInTransit: vi.fn(),
      confirmDelivered: vi.fn(),
      recordDiscrepancy: vi.fn(),
    };

    const retryRepo = {
      getDeliveryById: vi.fn().mockResolvedValue(assigned),
      markPickedUp: vi
        .fn()
        .mockRejectedValueOnce(new Error('Transient DDB write error'))
        .mockResolvedValueOnce(pickedUp),
    } as unknown as DeliveriesRepository;

    const retryService = new DeliveriesService(
      retryRepo,
      {} as NgoRequestsRepository,
      invService
    );

    await expect(retryService.pickupDelivery('vol-1', 'DEL-1')).rejects.toThrow(
      'Transient DDB write error'
    );
    const retryRes = await retryService.pickupDelivery('vol-1', 'DEL-1');
    expect(retryRes.delivery.status).toBe('PICKED_UP');
    expect(invService.markPickedUp).toHaveBeenCalledTimes(2);
  });

  it('prevents concurrent duplicate pickup via DeliveriesRepository conditional write (409)', async () => {
    const assigned: DeliveryRecord = {
      ...baseDelivery,
      status: 'ASSIGNED',
      assignedVolunteerId: 'vol-1',
    };
    const pickedUp: DeliveryRecord = { ...assigned, status: 'PICKED_UP' };

    const invService: InventoryDeliveryService = {
      markPickedUp: vi.fn().mockResolvedValue(undefined),
      markInTransit: vi.fn(),
      confirmDelivered: vi.fn(),
      recordDiscrepancy: vi.fn(),
    };

    const raceRepo = {
      getDeliveryById: vi.fn().mockResolvedValue(assigned),
      markPickedUp: vi
        .fn()
        .mockResolvedValueOnce(pickedUp)
        .mockRejectedValueOnce(
          new ConflictError('Only ASSIGNED deliveries assigned to you can be marked picked up')
        ),
    } as unknown as DeliveriesRepository;

    const raceService = new DeliveriesService(
      raceRepo,
      {} as NgoRequestsRepository,
      invService
    );

    const [first, second] = await Promise.allSettled([
      raceService.pickupDelivery('vol-1', 'DEL-1'),
      raceService.pickupDelivery('vol-1', 'DEL-1'),
    ]);

    expect(first.status).toBe('fulfilled');
    expect(second.status).toBe('rejected');
    if (second.status === 'rejected') {
      expect(second.reason).toBeInstanceOf(ConflictError);
    }
  });
});
