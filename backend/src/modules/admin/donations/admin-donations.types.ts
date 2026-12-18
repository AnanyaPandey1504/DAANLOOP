export type DonationStatus =
  | 'DRAFT'
  | 'PENDING_COLLECTION'
  | 'COLLECTED'
  | 'VERIFIED'
  | 'PARTIALLY_VERIFIED'
  | 'REJECTED'
  | 'COMPLETED';

export interface DeclaredDonationItem {
  category: string;
  quantity: number;
}

/**
 * Sanitized donation view for Admin endpoints.
 * Explicitly excludes tracking tokens, token hashes, PII, and raw S3 photo keys.
 */
export interface AdminDonationSummary {
  donationId: string;
  locationId: string;
  declaredItems: DeclaredDonationItem[];
  status: DonationStatus;
  submittedAt?: string;
  collectionBatchId?: string;
  verifiedAt?: string;
}

export interface ListAdminDonationsResult {
  items: AdminDonationSummary[];
  nextToken?: string;
}

/**
 * Integration boundary for Member 1's Donations repository/service.
 */
export interface AdminDonationsReader {
  listDonations(
    limit: number,
    nextToken?: string
  ): Promise<ListAdminDonationsResult>;
  getDonationById(donationId: string): Promise<AdminDonationSummary | null>;
}
