import type { AdminDashboardRepository } from './dashboard.repository';
import type {
  AdminDashboardSummary,
  DonationMetricsProvider,
  InventoryMetricsProvider,
  UserDirectoryMetricsProvider,
} from './dashboard.types';

export class AdminDashboardService {
  constructor(
    private readonly repository: AdminDashboardRepository,
    private readonly donationMetricsProvider?: DonationMetricsProvider,
    private readonly inventoryMetricsProvider?: InventoryMetricsProvider,
    private readonly userDirectoryMetricsProvider?: UserDirectoryMetricsProvider
  ) {}

  async getSummary(): Promise<AdminDashboardSummary> {
    const [pending, approved, partiallyApproved, rejected, deliveries] =
      await Promise.all([
        this.repository.countNgoRequestsByStatus('PENDING'),
        this.repository.countNgoRequestsByStatus('APPROVED'),
        this.repository.countNgoRequestsByStatus('PARTIALLY_APPROVED'),
        this.repository.countNgoRequestsByStatus('REJECTED'),
        this.repository.countDeliveries(),
      ]);

    const unavailableIntegrations: string[] = [];

    const donations = this.donationMetricsProvider
      ? await this.donationMetricsProvider.getDonationMetrics()
      : (unavailableIntegrations.push('DONATIONS (Member 1)'), null);

    const inventory = this.inventoryMetricsProvider
      ? await this.inventoryMetricsProvider.getInventoryMetrics()
      : (unavailableIntegrations.push('INVENTORY (Member 2)'), null);

    const users = this.userDirectoryMetricsProvider
      ? await this.userDirectoryMetricsProvider.getUserDirectoryMetrics()
      : (unavailableIntegrations.push('USER_DIRECTORY (Cognito)'), null);

    return {
      donations,
      inventory,
      ngoRequests: {
        pending,
        approved,
        partiallyApproved,
        rejected,
      },
      deliveries,
      users,
      unavailableIntegrations,
      generatedAt: new Date().toISOString(),
    };
  }
}
