import type { ReservedAllocation } from '../ngo-requests/ngo-requests.types';
import type { DeliveryDiscrepancyItem } from './deliveries.types';

/**
 * Integration contract for Member 2's inventory transition functions.
 * Uses deliveryId as the stable idempotency/operation reference.
 */
export interface InventoryDeliveryService {
  markPickedUp(
    allocations: ReservedAllocation[],
    deliveryId: string
  ): Promise<void>;
  markInTransit(
    allocations: ReservedAllocation[],
    deliveryId: string
  ): Promise<void>;
  confirmDelivered(
    allocations: ReservedAllocation[],
    deliveryId: string
  ): Promise<void>;
  recordDiscrepancy(
    allocations: ReservedAllocation[],
    discrepancyItems: DeliveryDiscrepancyItem[],
    deliveryId: string
  ): Promise<void>;
}
