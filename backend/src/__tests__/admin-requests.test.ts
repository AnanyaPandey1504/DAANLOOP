import {
  ConditionalCheckFailedException,
  TransactionCanceledException,
} from '@aws-sdk/client-dynamodb';
import { describe, expect, it, vi } from 'vitest';
import {
  ConflictError,
  InternalError,
  NotFoundError,
  ValidationError,
} from '../shared/errors';
import { AdminRequestsService } from '../modules/admin-requests/admin-requests.service';
import { validateAdminApproval } from '../modules/admin-requests/admin-requests.validation';
import { InventoryReservationAdapter } from '../modules/admin-requests/inventory-reservation.adapter';
import type { InventoryReservationService } from '../modules/admin-requests/inventory-reservation.interface';
import type { InventoryService } from '../services/inventoryService';
import type { NgoRequestsRepository } from '../modules/ngo-requests/ngo-requests.repository';
import type { NgoRequestRecord } from '../modules/ngo-requests/ngo-requests.types';

function makeMockRepo(
  overrides: Partial<NgoRequestsRepository> = {}
): NgoRequestsRepository {
  return {
    getRequestById: vi.fn().mockResolvedValue(null),
    rejectPendingRequest: vi.fn(),
    approvePendingRequest: vi.fn(),
    ...overrides,
  } as unknown as NgoRequestsRepository;
}

const pendingRequest: NgoRequestRecord = {
  requestId: 'REQ-100',
  ngoId: 'ngo-1',
  requestedItems: [
    { category: 'SWEATERS', quantity: 20 },
    { category: 'BLANKETS', quantity: 10 },
  ],
  urgent: false,
  status: 'PENDING',
  requestedAt: '2026-12-18T10:00:00.000Z',
};

describe('Admin Approval & Rejection', () => {
  it('validates full vs partial approval and allocation totals', () => {
    const full = validateAdminApproval(pendingRequest.requestedItems, {
      approvedItems: [
        { category: 'SWEATERS', quantity: 20 },
        { category: 'BLANKETS', quantity: 10 },
      ],
      allocations: [
        { category: 'SWEATERS', locationId: 'LOC-01', quantity: 12 },
        { category: 'SWEATERS', locationId: 'LOC-02', quantity: 8 },
        { category: 'BLANKETS', locationId: 'LOC-01', quantity: 10 },
      ],
    });
    expect(full.approvalType).toBe('APPROVED');

    const partial = validateAdminApproval(pendingRequest.requestedItems, {
      approvedItems: [{ category: 'SWEATERS', quantity: 15 }],
      allocations: [
        { category: 'SWEATERS', locationId: 'LOC-01', quantity: 10 },
        { category: 'SWEATERS', locationId: 'LOC-02', quantity: 5 },
      ],
    });
    expect(partial.approvalType).toBe('PARTIALLY_APPROVED');

    expect(() =>
      validateAdminApproval(pendingRequest.requestedItems, {
        approvedItems: [{ category: 'UNKNOWN', quantity: 1 }],
        allocations: [{ category: 'UNKNOWN', locationId: 'LOC-01', quantity: 1 }],
      })
    ).toThrow(ValidationError);

    expect(() =>
      validateAdminApproval(pendingRequest.requestedItems, {
        approvedItems: [{ category: 'SWEATERS', quantity: 25 }],
        allocations: [{ category: 'SWEATERS', locationId: 'LOC-01', quantity: 25 }],
      })
    ).toThrow(ValidationError);

    expect(() =>
      validateAdminApproval(pendingRequest.requestedItems, {
        approvedItems: [{ category: 'SWEATERS', quantity: 15 }],
        allocations: [{ category: 'SWEATERS', locationId: 'LOC-01', quantity: 14 }],
      })
    ).toThrow(ValidationError);
  });

  it('rejects a PENDING request and blocks rejecting non-PENDING', async () => {
    const rejected: NgoRequestRecord = {
      ...pendingRequest,
      status: 'REJECTED',
      rejectionReason: 'Out of stock',
    };
    const repo = makeMockRepo({
      getRequestById: vi.fn().mockResolvedValue(pendingRequest),
      rejectPendingRequest: vi.fn().mockResolvedValue(rejected),
    });
    const service = new AdminRequestsService(repo);

    const res = await service.rejectRequest('admin-1', 'REQ-100', 'Out of stock');
    expect(res.request.status).toBe('REJECTED');
    expect(res.auditLog.action).toBe('NGO_REQUEST_REJECTED');

    const nonPendingRepo = makeMockRepo({
      getRequestById: vi
        .fn()
        .mockResolvedValue({ ...pendingRequest, status: 'APPROVED' }),
    });
    await expect(
      new AdminRequestsService(nonPendingRepo).rejectRequest(
        'admin-1',
        'REQ-100',
        'Too late'
      )
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it('fails safely when InventoryReservationService is missing', async () => {
    const repo = makeMockRepo({
      getRequestById: vi.fn().mockResolvedValue(pendingRequest),
    });
    const service = new AdminRequestsService(repo);

    await expect(
      service.approveRequest('admin-1', 'REQ-100', {
        approvedItems: [{ category: 'SWEATERS', quantity: 10 }],
        allocations: [{ category: 'SWEATERS', locationId: 'LOC-01', quantity: 10 }],
      })
    ).rejects.toBeInstanceOf(InternalError);
  });

  it('approves request with valid reservation and rejects inconsistent reservation', async () => {
    const allocations = [
      { category: 'SWEATERS', locationId: 'LOC-01', quantity: 10 },
    ];
    const reservationService: InventoryReservationService = {
      reserveStock: vi.fn().mockResolvedValue(allocations),
    };
    const repo = makeMockRepo({
      getRequestById: vi.fn().mockResolvedValue(pendingRequest),
      approvePendingRequest: vi.fn().mockResolvedValue({
        ...pendingRequest,
        status: 'PARTIALLY_APPROVED',
        reservedAllocations: allocations,
      }),
    });

    const service = new AdminRequestsService(repo, reservationService);
    const res = await service.approveRequest('admin-1', 'REQ-100', {
      approvedItems: [{ category: 'SWEATERS', quantity: 10 }],
      allocations,
    });

    expect(res.request.status).toBe('PARTIALLY_APPROVED');
    expect(reservationService.reserveStock).toHaveBeenCalledWith(
      allocations,
      'REQ-100'
    );

    const badReservation: InventoryReservationService = {
      reserveStock: vi
        .fn()
        .mockResolvedValue([
          { category: 'SWEATERS', locationId: 'LOC-01', quantity: 9 },
        ]),
    };
    const badService = new AdminRequestsService(repo, badReservation);
    await expect(
      badService.approveRequest('admin-1', 'REQ-100', {
        approvedItems: [{ category: 'SWEATERS', quantity: 10 }],
        allocations,
      })
    ).rejects.toBeInstanceOf(InternalError);

    const missingRepo = makeMockRepo({
      getRequestById: vi.fn().mockResolvedValue(null),
    });
    await expect(
      new AdminRequestsService(missingRepo, reservationService).approveRequest(
        'admin-1',
        'REQ-404',
        {
          approvedItems: [{ category: 'SWEATERS', quantity: 10 }],
          allocations,
        }
      )
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('maps recognized AWS/inventory conflicts to 409 and preserves unexpected errors', async () => {
    const allocations = [
      { category: 'SWEATERS', locationId: 'LOC-01', quantity: 10 },
    ];

    const directCondErr = new ConditionalCheckFailedException({
      message: 'cond failed',
      $metadata: {},
    });
    const txCondErr = new TransactionCanceledException({
      message: 'tx canceled',
      $metadata: {},
      CancellationReasons: [{ Code: 'ConditionalCheckFailed' }],
    });
    const txConflictErr = new TransactionCanceledException({
      message: 'tx conflict',
      $metadata: {},
      CancellationReasons: [{ Code: 'TransactionConflict' }],
    });
    const txMixedErr = new TransactionCanceledException({
      message: 'tx mixed',
      $metadata: {},
      CancellationReasons: [
        { Code: 'None' },
        { Code: 'ConditionalCheckFailed' },
      ],
    });
    const txThroughputErr = new TransactionCanceledException({
      message: 'tx throughput',
      $metadata: {},
      CancellationReasons: [{ Code: 'ProvisionedThroughputExceeded' }],
    });
    const txNoReasonsErr = new TransactionCanceledException({
      message: 'tx no reasons',
      $metadata: {},
    });
    const unrelatedConflictErr = new Error('DNS conflict in upstream');
    const networkErr = new Error('Network timeout');

    const mockInventoryService = {
      reserveStock: vi
        .fn()
        .mockRejectedValueOnce(directCondErr)
        .mockRejectedValueOnce(txCondErr)
        .mockRejectedValueOnce(txConflictErr)
        .mockRejectedValueOnce(txMixedErr)
        .mockRejectedValueOnce(txThroughputErr)
        .mockRejectedValueOnce(txNoReasonsErr)
        .mockRejectedValueOnce(new Error('Insufficient available stock'))
        .mockRejectedValueOnce(new Error('Different allocations for same requestId'))
        .mockRejectedValueOnce(unrelatedConflictErr)
        .mockRejectedValueOnce(networkErr),
    } as unknown as InventoryService;

    const adapter = new InventoryReservationAdapter(mockInventoryService);

    await expect(
      adapter.reserveStock(allocations, 'REQ-100')
    ).rejects.toBeInstanceOf(ConflictError);
    await expect(
      adapter.reserveStock(allocations, 'REQ-100')
    ).rejects.toBeInstanceOf(ConflictError);
    await expect(
      adapter.reserveStock(allocations, 'REQ-100')
    ).rejects.toBeInstanceOf(ConflictError);
    await expect(
      adapter.reserveStock(allocations, 'REQ-100')
    ).rejects.toBeInstanceOf(ConflictError);
    await expect(adapter.reserveStock(allocations, 'REQ-100')).rejects.toBe(
      txThroughputErr
    );
    await expect(adapter.reserveStock(allocations, 'REQ-100')).rejects.toBe(
      txNoReasonsErr
    );
    await expect(
      adapter.reserveStock(allocations, 'REQ-100')
    ).rejects.toBeInstanceOf(ConflictError);
    await expect(
      adapter.reserveStock(allocations, 'REQ-100')
    ).rejects.toBeInstanceOf(ConflictError);
    await expect(adapter.reserveStock(allocations, 'REQ-100')).rejects.toBe(
      unrelatedConflictErr
    );
    await expect(adapter.reserveStock(allocations, 'REQ-100')).rejects.toBe(
      networkErr
    );
  });
});
