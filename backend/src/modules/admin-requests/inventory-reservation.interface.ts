import type { StockAllocation } from './admin-requests.types';

/**
 * Integration contract for Member 2's atomic inventory reservation function
 * (expected at backend/src/services/inventoryService.ts).
 */
export interface InventoryReservationService {
  reserveStock(
    allocations: StockAllocation[],
    requestId: string
  ): Promise<StockAllocation[]>;
}
