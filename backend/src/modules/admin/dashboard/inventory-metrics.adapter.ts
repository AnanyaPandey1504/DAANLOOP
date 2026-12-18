import type { InventoryService } from '../../../services/inventoryService';
import type {
  InventoryMetrics,
  InventoryMetricsProvider,
} from './dashboard.types';

/**
 * Adapter bridging Member 2's InventoryService.getInventorySummary()
 * into AdminDashboardService's InventoryMetricsProvider interface.
 */
export class InventoryMetricsAdapter implements InventoryMetricsProvider {
  constructor(private readonly inventoryService: InventoryService) {}

  async getInventoryMetrics(): Promise<InventoryMetrics> {
    const summary = await this.inventoryService.getInventorySummary({});
    return {
      totalAvailableInventory: summary.available,
      totalReservedInventory: summary.reserved,
    };
  }
}
