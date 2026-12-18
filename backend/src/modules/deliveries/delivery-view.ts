import type { DeliveryRecord } from './deliveries.types';
import { canonicalCategory } from '../inventory/stock-mutations';

/** Public portal view, alongside the original delivery ID and allocation fields. */
export function deliveryView(delivery: DeliveryRecord) {
  const items = delivery.approvedItems.map((item) => ({ ...item, category: canonicalCategory(item.category) }));
  const received = delivery.discrepancy ? items.map((item) => ({
    category: item.category,
    quantity: delivery.discrepancy!.items.filter((row) => canonicalCategory(row.category) === item.category).reduce((sum, row) => sum + row.receivedQuantity, 0),
  })) : delivery.status === 'DELIVERED' ? items : undefined;
  return { ...delivery, id: delivery.deliveryId, items, received, discrepancy: delivery.discrepancy?.reason, discrepancyDetails: delivery.discrepancy };
}
