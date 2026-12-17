import type { DonationItem } from './donation';

export type NgoRequestStatus =
  | 'PENDING'
  | 'APPROVED'
  | 'PARTIALLY_APPROVED'
  | 'REJECTED'
  | 'CANCELLED'
  | 'COMPLETED';

export interface NgoRequest {
  requestId: string;
  ngoId: string;
  requestedItems: DonationItem[];
  approvedItems?: DonationItem[];
  reservedItems?: DonationItem[];
  urgent: boolean;
  status: NgoRequestStatus;
  requestedAt: string;
  approvedAt?: string;
}
