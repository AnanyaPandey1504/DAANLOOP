import type { DonationInspections } from '../validators/donation-inspections';

export type DonationStatus =
  | "SUBMITTED"
  | "PENDING_COLLECTION"
  | "COLLECTED"
  | "VERIFIED"
  | "PARTIALLY_VERIFIED"
  | "REJECTED"
  | "COMPLETED";

export interface DonationItem {
  category: string;
  quantity: number;
}

export interface Donation {
  donationId: string;
  locationId: string;
  status: DonationStatus;
  items: DonationItem[];
  photoKey?: string;
}

export type CollectionBatchStatus =
  | "CREATED"
  | "ASSIGNED"
  | "COLLECTED"
  | "VERIFIED"
  | "PARTIALLY_VERIFIED"
  | "CANCELLED";

export interface VerificationItem {
  category: string;
  declaredQuantity: number;
  usableQuantity: number;
  rejectedQuantity: number;
}

export interface BatchVerification {
  batchId: string;
  volunteerId: string;
  items: VerificationItem[];
  verifiedAt: string;
  discrepancyNotes?: string;
  inspections?: DonationInspections;
  operationKey?: string;
}

export interface CollectionBatch {
  batchId: string;
  locationId: string;
  donationIds: string[];
  assignedVolunteerId?: string;
  status: CollectionBatchStatus;
  createdAt: string;
  updatedAt: string;
  verification?: BatchVerification;
}
