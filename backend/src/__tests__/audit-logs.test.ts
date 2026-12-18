import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildAuditLogItem,
  DynamoDBAuditLogsRepository,
  writeAuditLogSafely,
  type AuditLogsRepository,
} from '../shared/audit';
import * as dynamodbModule from '../shared/dynamodb';
import { AdminRequestsService } from '../modules/admin-requests/admin-requests.service';
import type { DeliveriesRepository } from '../modules/deliveries/deliveries.repository';
import { DeliveriesService } from '../modules/deliveries/deliveries.service';
import type { InventoryDeliveryService } from '../modules/deliveries/inventory-delivery.interface';
import { MockInventoryService } from '../modules/inventory/mock-inventory.service';
import type { NgoRequestsRepository } from '../modules/ngo-requests/ngo-requests.repository';
import { NgoRequestsService } from '../modules/ngo-requests/ngo-requests.service';
import type { NgoRequestRecord } from '../modules/ngo-requests/ngo-requests.types';

describe('AuditLogs Persistence', () => {
  const sendMock = vi.fn();

  beforeEach(() => {
    process.env.AUDIT_LOGS_TABLE = 'AuditLogsTest';
    sendMock.mockReset();
    vi.spyOn(dynamodbModule, 'getDynamoDbClient').mockReturnValue({
      send: sendMock,
    } as never);
  });

  it('DynamoDBAuditLogsRepository writes PutCommand to AUDIT_LOGS_TABLE and propagates errors', async () => {
    const repo = new DynamoDBAuditLogsRepository();
    const entry = buildAuditLogItem({
      entityType: 'NGO_REQUEST',
      entityId: 'REQ-1',
      action: 'NGO_REQUEST_CREATED',
      actorId: 'ngo-1',
      actorRole: 'NGO',
    });

    sendMock.mockResolvedValueOnce({});
    await repo.writeAuditLog(entry);
    expect(sendMock).toHaveBeenCalledTimes(1);

    sendMock.mockRejectedValueOnce(new Error('DDB write failed'));
    await expect(repo.writeAuditLog(entry)).rejects.toThrow('DDB write failed');
  });

  it('writeAuditLogSafely logs failures without failing the committed business operation', async () => {
    const failingRepo: AuditLogsRepository = {
      writeAuditLog: vi.fn().mockRejectedValue(new Error('Audit table down')),
    };
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const entry = buildAuditLogItem({
      entityType: 'DELIVERY',
      entityId: 'DEL-1',
      action: 'DELIVERY_CONFIRMED',
      actorId: 'ngo-1',
      actorRole: 'NGO',
    });

    await expect(writeAuditLogSafely(failingRepo, entry)).resolves.toBeUndefined();
    expect(errorSpy).toHaveBeenCalledTimes(1);
    errorSpy.mockRestore();
  });

  it('persists audit records from NGO, Admin, and Delivery services without sensitive data', async () => {
    const writeAuditLog = vi.fn().mockResolvedValue(undefined);
    const auditRepo: AuditLogsRepository = { writeAuditLog };

    const ngoRepo = {
      createRequest: vi.fn().mockResolvedValue(undefined),
    } as unknown as NgoRequestsRepository;
    const ngoService = new NgoRequestsService(
      ngoRepo,
      new MockInventoryService(),
      undefined,
      auditRepo
    );
    await ngoService.createRequest('ngo-1', {
      requestedItems: [{ category: 'BLANKETS', quantity: 5 }],
    });

    const pending: NgoRequestRecord = {
      requestId: 'REQ-1',
      ngoId: 'ngo-1',
      requestedItems: [{ category: 'BLANKETS', quantity: 5 }],
      urgent: false,
      status: 'PENDING',
      requestedAt: '2026-12-18T10:00:00.000Z',
    };
    const adminRepo = {
      getRequestById: vi.fn().mockResolvedValue(pending),
      rejectPendingRequest: vi
        .fn()
        .mockResolvedValue({ ...pending, status: 'REJECTED' }),
    } as unknown as NgoRequestsRepository;
    const adminService = new AdminRequestsService(
      adminRepo,
      undefined,
      undefined,
      auditRepo
    );
    await adminService.rejectRequest('admin-1', 'REQ-1', 'Out of stock');

    const delRepo = {
      getDeliveryById: vi.fn().mockResolvedValue({
        deliveryId: 'DEL-1',
        requestId: 'REQ-1',
        ngoId: 'ngo-1',
        assignedVolunteerId: 'vol-1',
        status: 'IN_TRANSIT',
        approvedItems: [{ category: 'BLANKETS', quantity: 5 }],
        reservedAllocations: [
          { category: 'BLANKETS', locationId: 'LOC-01', quantity: 5 },
        ],
        createdAt: '2026-12-18T10:00:00.000Z',
        updatedAt: '2026-12-18T10:00:00.000Z',
      }),
      markDelivered: vi.fn().mockResolvedValue({
        deliveryId: 'DEL-1',
        status: 'DELIVERED',
        reservedAllocations: [
          { category: 'BLANKETS', locationId: 'LOC-01', quantity: 5 },
        ],
      }),
    } as unknown as DeliveriesRepository;
    const invDel: InventoryDeliveryService = {
      markPickedUp: vi.fn(),
      markInTransit: vi.fn(),
      confirmDelivered: vi.fn().mockResolvedValue(undefined),
      recordDiscrepancy: vi.fn(),
    };
    const delService = new DeliveriesService(
      delRepo,
      ngoRepo,
      invDel,
      undefined,
      auditRepo
    );
    await delService.confirmDelivery('ngo-1', 'DEL-1');

    expect(writeAuditLog).toHaveBeenCalledTimes(3);
    for (const call of writeAuditLog.mock.calls) {
      const serialized = JSON.stringify(call[0]);
      expect(serialized).not.toContain('tokenHash');
      expect(serialized).not.toContain('trackingToken');
      expect(serialized).not.toContain('photoKey');
    }
  });
});
