import type { DonationItem } from './donation';

export type DeliveryStatus =
  | 'ASSIGNED'
  | 'PICKED_UP'
  | 'IN_TRANSIT'
  | 'DELIVERED'
  | 'DISCREPANCY';

export interface DeliveryRecord {
  deliveryId: string;
  requestId: string;
  ngoId: string;
  volunteerId: string;
  items: DonationItem[];
  status: DeliveryStatus;
  dispatchTime?: string;
  deliveryTime?: string;
  discrepancyNotes?: string;
}
