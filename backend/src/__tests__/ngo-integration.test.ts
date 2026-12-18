import { describe, expect, it, vi } from 'vitest';
import { dynamoDBDocumentClient } from '../config/dynamodb';
import { handler as getNgoInventory } from '../handlers/ngo-requests/get-ngo-inventory';
import { handler as getNgoMe } from '../handlers/ngo-requests/get-ngo-me';
import { InventoryReadAdapter } from '../modules/inventory/inventory-read.adapter';
import type { NgoRequestsRepository } from '../modules/ngo-requests/ngo-requests.repository';
import { NgoRequestsService } from '../modules/ngo-requests/ngo-requests.service';
import { DynamoDBInventoryRepository } from '../repositories/dynamodbInventoryRepository';
import { InventoryService } from '../services/inventoryService';
import { ConflictError, ValidationError } from '../shared/errors';
import {
  createApiGatewayEvent,
  expectErrorResponse,
  expectSuccessResponse,
} from './helpers/api-gateway';

describe('NGO Real Inventory & Profile Integration', () => {
  it('InventoryReadAdapter sums AVAILABLE stock across locations and returns null for unknown category', async () => {
    const mockInventoryService = {
      getInventory: vi
        .fn()
        .mockResolvedValueOnce([
          { locationId: 'LOC-01', category: 'BLANKETS', status: 'AVAILABLE', quantity: 12 },
          { locationId: 'LOC-02', category: 'BLANKETS', status: 'AVAILABLE', quantity: 8 },
        ])
        .mockResolvedValueOnce([]),
    } as unknown as InventoryService;

    const adapter = new InventoryReadAdapter(mockInventoryService);

    await expect(adapter.getAvailableStock('BLANKETS')).resolves.toBe(20);
    await expect(adapter.getAvailableStock('UNKNOWN')).resolves.toBeNull();
  });

  it('GET /v1/ngos/me enforces NGO role and returns Cognito sub', async () => {
    expectErrorResponse(
      await getNgoMe(createApiGatewayEvent()),
      401,
      'UNAUTHORIZED'
    );
    expectErrorResponse(
      await getNgoMe(createApiGatewayEvent({ userId: 'vol-1', roles: ['VOLUNTEER'] })),
      403,
      'FORBIDDEN'
    );

    const res = await getNgoMe(
      createApiGatewayEvent({ userId: 'ngo-sub-1', roles: ['NGO'] })
    );
    const body = expectSuccessResponse<{ ngoId: string; roles: string[] }>(res, 200);
    expect(body.data).toEqual({ ngoId: 'ngo-sub-1', roles: ['NGO'] });
  });

  it('GET /v1/ngos/inventory enforces NGO role and aggregates AVAILABLE stock', async () => {
    expectErrorResponse(
      await getNgoInventory(createApiGatewayEvent()),
      401,
      'UNAUTHORIZED'
    );
    expectErrorResponse(
      await getNgoInventory(
        createApiGatewayEvent({ userId: 'admin-1', roles: ['ADMIN'] })
      ),
      403,
      'FORBIDDEN'
    );

    const spy = vi
      .spyOn(InventoryService.prototype, 'getInventory')
      .mockResolvedValueOnce([
        {
          PK: 'LOC-01',
          SK: 'BLANKETS#AVAILABLE',
          GSI1PK: 'AVAILABLE',
          GSI1SK: 'BLANKETS#LOC-01',
          locationId: 'LOC-01',
          category: 'BLANKETS',
          status: 'AVAILABLE',
          quantity: 10,
          version: 1,
          updatedAt: '2026-12-18T10:00:00.000Z',
        },
        {
          PK: 'LOC-02',
          SK: 'BLANKETS#AVAILABLE',
          GSI1PK: 'AVAILABLE',
          GSI1SK: 'BLANKETS#LOC-02',
          locationId: 'LOC-02',
          category: 'BLANKETS',
          status: 'AVAILABLE',
          quantity: 5,
          version: 1,
          updatedAt: '2026-12-18T10:00:00.000Z',
        },
        {
          PK: 'LOC-01',
          SK: 'SWEATERS#RESERVED',
          GSI1PK: 'RESERVED',
          GSI1SK: 'SWEATERS#LOC-01',
          locationId: 'LOC-01',
          category: 'SWEATERS',
          status: 'RESERVED',
          quantity: 99,
          version: 1,
          updatedAt: '2026-12-18T10:00:00.000Z',
        },
      ]);

    const res = await getNgoInventory(
      createApiGatewayEvent({ userId: 'ngo-1', roles: ['NGO'] })
    );
    const body = expectSuccessResponse<
      { category: string; availableQuantity: number }[]
    >(res, 200);

    expect(body.data).toEqual([{ category: 'BLANKETS', availableQuantity: 15 }]);
    spy.mockRestore();
  });

  it('distinguishes known zero-stock category (409) from unknown category (400) and aggregates 3 locations', async () => {
    const mockInventoryService = {
      getInventory: vi
        .fn()
        .mockResolvedValueOnce([
          { locationId: 'LOC-01', category: 'BLANKETS', status: 'AVAILABLE', quantity: 5 },
          { locationId: 'LOC-02', category: 'BLANKETS', status: 'AVAILABLE', quantity: 7 },
          { locationId: 'LOC-03', category: 'BLANKETS', status: 'AVAILABLE', quantity: 8 },
        ])
        .mockResolvedValueOnce([]),
    } as unknown as InventoryService;

    const adapter = new InventoryReadAdapter(mockInventoryService);
    const repo = {
      createRequest: vi.fn().mockResolvedValue(undefined),
    } as unknown as NgoRequestsRepository;
    const service = new NgoRequestsService(repo, adapter);

    const ok = await service.createRequest('ngo-1', {
      requestedItems: [{ category: 'BLANKETS', quantity: 20 }],
    });
    expect(ok.request.status).toBe('PENDING');

    await expect(
      service.createRequest('ngo-1', {
        requestedItems: [{ category: 'SWEATERS', quantity: 1 }],
      })
    ).rejects.toBeInstanceOf(ConflictError);

    await expect(
      service.createRequest('ngo-1', {
        requestedItems: [{ category: 'UNKNOWN_CAT', quantity: 1 }],
      })
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('paginates getInventory across multiple pages for locationId, GSI1 status, and Scan', async () => {
    const repo = new DynamoDBInventoryRepository();
    const sendSpy = vi
      .spyOn(dynamoDBDocumentClient, 'send')
      // locationId query (2 pages)
      .mockResolvedValueOnce({
        Items: [{ PK: 'LOC-01', SK: 'BLANKETS#AVAILABLE', category: 'BLANKETS', status: 'AVAILABLE', quantity: 5 }],
        LastEvaluatedKey: { PK: 'LOC-01', SK: 'BLANKETS#AVAILABLE' },
      } as never)
      .mockResolvedValueOnce({
        Items: [{ PK: 'LOC-01', SK: 'SWEATERS#AVAILABLE', category: 'SWEATERS', status: 'AVAILABLE', quantity: 3 }],
      } as never)
      // GSI1 status query (2 pages)
      .mockResolvedValueOnce({
        Items: [{ PK: 'LOC-01', SK: 'BLANKETS#AVAILABLE', category: 'BLANKETS', status: 'AVAILABLE', quantity: 5 }],
        LastEvaluatedKey: { PK: 'LOC-01', SK: 'BLANKETS#AVAILABLE' },
      } as never)
      .mockResolvedValueOnce({
        Items: [{ PK: 'LOC-02', SK: 'BLANKETS#AVAILABLE', category: 'BLANKETS', status: 'AVAILABLE', quantity: 4 }],
      } as never)
      // Scan (2 pages)
      .mockResolvedValueOnce({
        Items: [{ PK: 'LOC-01', SK: 'BLANKETS#AVAILABLE', category: 'BLANKETS', status: 'AVAILABLE', quantity: 5 }],
        LastEvaluatedKey: { PK: 'LOC-01', SK: 'BLANKETS#AVAILABLE' },
      } as never)
      .mockResolvedValueOnce({
        Items: [{ PK: 'LOC-03', SK: 'SOCKS#AVAILABLE', category: 'SOCKS', status: 'AVAILABLE', quantity: 9 }],
      } as never);

    const byLoc = await repo.getInventory({ locationId: 'LOC-01' });
    expect(byLoc).toHaveLength(2);

    const byStatus = await repo.getInventory({ status: 'AVAILABLE' });
    expect(byStatus).toHaveLength(2);

    const all = await repo.getInventory();
    expect(all).toHaveLength(2);

    expect(sendSpy).toHaveBeenCalledTimes(6);
    expect(
      (sendSpy.mock.calls[1][0] as { input: { ExclusiveStartKey?: unknown } })
        .input.ExclusiveStartKey
    ).toEqual({ PK: 'LOC-01', SK: 'BLANKETS#AVAILABLE' });
    expect(
      (sendSpy.mock.calls[3][0] as { input: { ExclusiveStartKey?: unknown } })
        .input.ExclusiveStartKey
    ).toEqual({ PK: 'LOC-01', SK: 'BLANKETS#AVAILABLE' });
    expect(
      (sendSpy.mock.calls[5][0] as { input: { ExclusiveStartKey?: unknown } })
        .input.ExclusiveStartKey
    ).toEqual({ PK: 'LOC-01', SK: 'BLANKETS#AVAILABLE' });
    sendSpy.mockRestore();
  });
});
