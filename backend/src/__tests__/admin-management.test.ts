import { describe, expect, it, vi } from 'vitest';
import { InternalError, NotFoundError } from '../shared/errors';
import type { AdminDashboardRepository } from '../modules/admin/dashboard/dashboard.repository';
import { AdminDashboardService } from '../modules/admin/dashboard/dashboard.service';
import { InventoryMetricsAdapter } from '../modules/admin/dashboard/inventory-metrics.adapter';
import type { InventoryService } from '../services/inventoryService';
import { listAdminDonationsQuerySchema } from '../modules/admin/donations/admin-donations.schema';
import { AdminDonationsService } from '../modules/admin/donations/admin-donations.service';
import type { AdminDonationsReader } from '../modules/admin/donations/admin-donations.types';
import type { AdminNgosRepository } from '../modules/admin/ngos/admin-ngos.repository';
import { AdminNgosService } from '../modules/admin/ngos/admin-ngos.service';
import type { NgoDirectoryProvider } from '../modules/admin/ngos/admin-ngos.types';
import type { AdminVolunteersRepository } from '../modules/admin/volunteers/admin-volunteers.repository';
import { AdminVolunteersService } from '../modules/admin/volunteers/admin-volunteers.service';
import type { VolunteerDirectoryProvider } from '../modules/admin/volunteers/admin-volunteers.types';

describe('Admin Dashboard Service', () => {
  it('aggregates NGO request and delivery counts and reports missing providers', async () => {
    const repo = {
      countNgoRequestsByStatus: vi
        .fn()
        .mockResolvedValueOnce(3)
        .mockResolvedValueOnce(5)
        .mockResolvedValueOnce(1)
        .mockResolvedValueOnce(2),
      countDeliveries: vi.fn().mockResolvedValue({ active: 4, completed: 7 }),
    } as unknown as AdminDashboardRepository;

    const service = new AdminDashboardService(repo);
    const summary = await service.getSummary();

    expect(summary.ngoRequests).toEqual({
      pending: 3,
      approved: 5,
      partiallyApproved: 1,
      rejected: 2,
    });
    expect(summary.deliveries).toEqual({ active: 4, completed: 7 });
    expect(summary.donations).toBeNull();
    expect(summary.inventory).toBeNull();
    expect(summary.users).toBeNull();
    expect(summary.unavailableIntegrations).toEqual([
      'DONATIONS (Member 1)',
      'INVENTORY (Member 2)',
      'USER_DIRECTORY (Cognito)',
    ]);
    expect(Number.isNaN(Date.parse(summary.generatedAt))).toBe(false);
  });

  it('propagates repository errors safely', async () => {
    const repo = {
      countNgoRequestsByStatus: vi.fn().mockRejectedValue(new Error('DDB down')),
      countDeliveries: vi.fn(),
    } as unknown as AdminDashboardRepository;

    await expect(new AdminDashboardService(repo).getSummary()).rejects.toThrow(
      'DDB down'
    );
  });

  it('maps InventoryService.getInventorySummary() into AdminDashboardService and handles zero/errors', async () => {
    const mockInventoryService = {
      getInventorySummary: vi
        .fn()
        .mockResolvedValueOnce({
          totalItems: 100,
          available: 65,
          reserved: 20,
          pickedUp: 5,
          inTransit: 5,
          delivered: 5,
        })
        .mockResolvedValueOnce({
          totalItems: 0,
          available: 0,
          reserved: 0,
          pickedUp: 0,
          inTransit: 0,
          delivered: 0,
        })
        .mockRejectedValueOnce(new Error('Inventory DDB error')),
    } as unknown as InventoryService;

    const adapter = new InventoryMetricsAdapter(mockInventoryService);
    const repo = {
      countNgoRequestsByStatus: vi.fn().mockResolvedValue(1),
      countDeliveries: vi.fn().mockResolvedValue({ active: 2, completed: 3 }),
    } as unknown as AdminDashboardRepository;

    const service = new AdminDashboardService(repo, undefined, adapter);
    const summary = await service.getSummary();
    expect(summary.inventory).toEqual({
      totalAvailableInventory: 65,
      totalReservedInventory: 20,
    });
    expect(summary.unavailableIntegrations).toEqual([
      'DONATIONS (Member 1)',
      'USER_DIRECTORY (Cognito)',
    ]);

    await expect(adapter.getInventoryMetrics()).resolves.toEqual({
      totalAvailableInventory: 0,
      totalReservedInventory: 0,
    });
    await expect(adapter.getInventoryMetrics()).rejects.toThrow(
      'Inventory DDB error'
    );
  });
});

describe('Admin Donations Service', () => {
  it('fails safely when Member 1 provider is missing', async () => {
    const service = new AdminDonationsService();
    await expect(service.listDonations({ limit: 20 })).rejects.toBeInstanceOf(
      InternalError
    );
    await expect(service.getDonationById('DON-1')).rejects.toBeInstanceOf(
      InternalError
    );
  });

  it('validates query params, lists donations, and returns 404 when missing', async () => {
    expect(listAdminDonationsQuerySchema.safeParse({ limit: 0 }).success).toBe(
      false
    );
    expect(listAdminDonationsQuerySchema.safeParse({ limit: 25 }).success).toBe(
      true
    );

    const reader: AdminDonationsReader = {
      listDonations: vi.fn().mockResolvedValue({
        items: [
          {
            donationId: 'DON-1',
            locationId: 'LOC-01',
            declaredItems: [{ category: 'BLANKETS', quantity: 5 }],
            status: 'PENDING_COLLECTION',
          },
        ],
      }),
      getDonationById: vi.fn().mockResolvedValue(null),
    };

    const service = new AdminDonationsService(reader);
    const list = await service.listDonations({ limit: 20 });
    expect(list.items).toHaveLength(1);
    expect(list.items[0]).not.toHaveProperty('tokenHash');

    await expect(service.getDonationById('DON-404')).rejects.toBeInstanceOf(
      NotFoundError
    );
  });
});

describe('Admin Volunteers Service', () => {
  it('fails safely when Cognito directory provider is missing', async () => {
    const repo = {} as AdminVolunteersRepository;
    const service = new AdminVolunteersService(repo);

    await expect(service.listVolunteers({ limit: 20 })).rejects.toBeInstanceOf(
      InternalError
    );
    await expect(service.getVolunteerById('vol-1')).rejects.toBeInstanceOf(
      InternalError
    );
  });

  it('returns zero delivery counts for existing volunteer and 404 when missing', async () => {
    const repo = {
      getDeliveryActivity: vi.fn().mockResolvedValue({
        assignedDeliveriesCount: 0,
        completedDeliveriesCount: 0,
      }),
    } as unknown as AdminVolunteersRepository;

    const directory: VolunteerDirectoryProvider = {
      listVolunteers: vi.fn().mockResolvedValue({
        items: [{ volunteerId: 'vol-1', accountStatus: 'CONFIRMED' }],
      }),
      getVolunteerById: vi
        .fn()
        .mockResolvedValueOnce({ volunteerId: 'vol-1', accountStatus: 'CONFIRMED' })
        .mockResolvedValueOnce(null),
    };

    const service = new AdminVolunteersService(repo, directory);
    const summary = await service.getVolunteerById('vol-1');

    expect(summary.assignedDeliveriesCount).toBe(0);
    expect(summary.completedDeliveriesCount).toBe(0);
    expect(summary.assignedCollectionBatchesCount).toBeNull();
    expect(summary.completedCollectionsCount).toBeNull();
    expect(summary.unavailableIntegrations).toEqual([
      'COLLECTION_BATCHES (Member 2)',
    ]);

    await expect(service.getVolunteerById('vol-missing')).rejects.toBeInstanceOf(
      NotFoundError
    );
  });
});

describe('Admin NGOs Service', () => {
  it('fails safely when NGO directory provider is missing', async () => {
    const repo = {} as AdminNgosRepository;
    const service = new AdminNgosService(repo);

    await expect(service.listNgos({ limit: 20 })).rejects.toBeInstanceOf(
      InternalError
    );
    await expect(service.getNgoById('ngo-1')).rejects.toBeInstanceOf(
      InternalError
    );
  });

  it('returns zero counts for existing NGO with no activity and 404 when missing', async () => {
    const repo = {
      getRequestActivity: vi.fn().mockResolvedValue({
        totalRequests: 0,
        pendingRequests: 0,
        approvedRequests: 0,
        partiallyApprovedRequests: 0,
        rejectedRequests: 0,
      }),
      getDeliveryActivity: vi.fn().mockResolvedValue({
        activeDeliveries: 0,
        completedDeliveries: 0,
      }),
    } as unknown as AdminNgosRepository;

    const directory: NgoDirectoryProvider = {
      listNgos: vi.fn().mockResolvedValue({
        items: [{ ngoId: 'ngo-1', accountStatus: 'CONFIRMED' }],
      }),
      getNgoById: vi
        .fn()
        .mockResolvedValueOnce({ ngoId: 'ngo-1', accountStatus: 'CONFIRMED' })
        .mockResolvedValueOnce(null),
    };

    const service = new AdminNgosService(repo, directory);
    const summary = await service.getNgoById('ngo-1');

    expect(summary.totalRequests).toBe(0);
    expect(summary.activeDeliveries).toBe(0);
    expect(summary.lastActivityAt).toBeUndefined();

    await expect(service.getNgoById('ngo-missing')).rejects.toBeInstanceOf(
      NotFoundError
    );
  });
});
