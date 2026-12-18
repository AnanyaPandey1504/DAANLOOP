import { describe, expect, it, vi } from 'vitest';
import { ConflictError, NotFoundError, ValidationError } from '../shared/errors';
import { MockInventoryService } from '../modules/inventory/mock-inventory.service';
import type { NgoRequestsRepository } from '../modules/ngo-requests/ngo-requests.repository';
import { createNgoRequestSchema } from '../modules/ngo-requests/ngo-requests.schema';
import { NgoRequestsService } from '../modules/ngo-requests/ngo-requests.service';
import type { NgoRequestRecord } from '../modules/ngo-requests/ngo-requests.types';

function makeMockRepo(
  overrides: Partial<NgoRequestsRepository> = {}
): NgoRequestsRepository {
  return {
    createRequest: vi.fn().mockResolvedValue(undefined),
    listRequestsByNgo: vi.fn().mockResolvedValue({ items: [] }),
    getRequestById: vi.fn().mockResolvedValue(null),
    cancelPendingRequest: vi.fn(),
    rejectPendingRequest: vi.fn(),
    approvePendingRequest: vi.fn(),
    ...overrides,
  } as unknown as NgoRequestsRepository;
}

const samplePending: NgoRequestRecord = {
  requestId: 'REQ-1',
  ngoId: 'ngo-1',
  requestedItems: [{ category: 'BLANKETS', quantity: 10 }],
  urgent: false,
  status: 'PENDING',
  requestedAt: '2026-12-18T10:00:00.000Z',
};

describe('NGO Requests Service & Schema', () => {
  it('creates a PENDING request for valid categories and stock', async () => {
    const repo = makeMockRepo();
    const service = new NgoRequestsService(repo, new MockInventoryService());

    const result = await service.createRequest('ngo-1', {
      requestedItems: [{ category: 'BLANKETS', quantity: 10 }],
      urgent: true,
    });

    expect(result.request.status).toBe('PENDING');
    expect(result.request.ngoId).toBe('ngo-1');
    expect(result.auditLog.action).toBe('NGO_REQUEST_CREATED');
    expect(repo.createRequest).toHaveBeenCalledTimes(1);
  });

  it('rejects empty, non-positive, non-integer, and duplicate categories in schema', () => {
    expect(createNgoRequestSchema.safeParse({ requestedItems: [] }).success).toBe(
      false
    );
    expect(
      createNgoRequestSchema.safeParse({
        requestedItems: [{ category: 'BLANKETS', quantity: 0 }],
      }).success
    ).toBe(false);
    expect(
      createNgoRequestSchema.safeParse({
        requestedItems: [{ category: 'BLANKETS', quantity: 1.5 }],
      }).success
    ).toBe(false);
    expect(
      createNgoRequestSchema.safeParse({
        requestedItems: [
          { category: 'BLANKETS', quantity: 5 },
          { category: 'BLANKETS', quantity: 2 },
        ],
      }).success
    ).toBe(false);
  });

  it('rejects unknown category and insufficient stock', async () => {
    const service = new NgoRequestsService(
      makeMockRepo(),
      new MockInventoryService()
    );

    await expect(
      service.createRequest('ngo-1', {
        requestedItems: [{ category: 'UNKNOWN_ITEM', quantity: 1 }],
      })
    ).rejects.toBeInstanceOf(ValidationError);

    await expect(
      service.createRequest('ngo-1', {
        requestedItems: [{ category: 'BLANKETS', quantity: 9999 }],
      })
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it('enforces NGO ownership on get and list cursor', async () => {
    const repo = makeMockRepo({
      getRequestById: vi.fn().mockResolvedValue(samplePending),
    });
    const service = new NgoRequestsService(repo, new MockInventoryService());

    await expect(service.getRequestForNgo('ngo-other', 'REQ-1')).rejects.toBeInstanceOf(
      NotFoundError
    );

    const owned = await service.getRequestForNgo('ngo-1', 'REQ-1');
    expect(owned.requestId).toBe('REQ-1');

    const foreignCursor = Buffer.from(
      JSON.stringify({
        requestId: 'REQ-1',
        ngoId: 'ngo-other',
        requestedAt: '2026-12-18T10:00:00.000Z',
      })
    ).toString('base64url');

    await expect(
      service.listRequestsForNgo('ngo-1', { limit: 20, nextToken: foreignCursor })
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('cancels PENDING request and rejects non-PENDING or concurrent cancel', async () => {
    const cancelledRecord: NgoRequestRecord = {
      ...samplePending,
      status: 'CANCELLED',
      cancelledAt: '2026-12-18T11:00:00.000Z',
    };
    const repo = makeMockRepo({
      getRequestById: vi.fn().mockResolvedValue(samplePending),
      cancelPendingRequest: vi.fn().mockResolvedValue(cancelledRecord),
    });
    const service = new NgoRequestsService(repo, new MockInventoryService());

    const res = await service.cancelRequestForNgo('ngo-1', 'REQ-1');
    expect(res.request.status).toBe('CANCELLED');
    expect(res.auditLog.action).toBe('NGO_REQUEST_CANCELLED');

    const approvedRepo = makeMockRepo({
      getRequestById: vi
        .fn()
        .mockResolvedValue({ ...samplePending, status: 'APPROVED' }),
    });
    const approvedService = new NgoRequestsService(
      approvedRepo,
      new MockInventoryService()
    );
    await expect(
      approvedService.cancelRequestForNgo('ngo-1', 'REQ-1')
    ).rejects.toBeInstanceOf(ConflictError);

    const raceRepo = makeMockRepo({
      getRequestById: vi.fn().mockResolvedValue(samplePending),
      cancelPendingRequest: vi
        .fn()
        .mockRejectedValue(new ConflictError('Only PENDING requests can be cancelled')),
    });
    const raceService = new NgoRequestsService(
      raceRepo,
      new MockInventoryService()
    );
    await expect(
      raceService.cancelRequestForNgo('ngo-1', 'REQ-1')
    ).rejects.toBeInstanceOf(ConflictError);
  });
});
