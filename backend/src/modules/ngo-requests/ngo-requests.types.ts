import type { AuditLogEntry } from '../../shared/audit';

export type NgoRequestStatus =
  | 'PENDING'
  | 'APPROVED'
  | 'PARTIALLY_APPROVED'
  | 'REJECTED'
  | 'CANCELLED'
  | 'COMPLETED';

export interface RequestedClothingItem {
  category: string;
  quantity: number;
}

/**
 * Matches the NgoRequests table schema in docs/database.md.
 */
export interface NgoRequestRecord {
  requestId: string;
  ngoId: string;
  requestedItems: RequestedClothingItem[];
  urgent: boolean;
  notes?: string;
  status: NgoRequestStatus;
  requestedAt: string;
  cancelledAt?: string;
}

export interface CreateNgoRequestResult {
  request: NgoRequestRecord;
  auditLog: AuditLogEntry;
}

export interface CancelNgoRequestResult {
  request: NgoRequestRecord;
  auditLog: AuditLogEntry;
}

export interface ListNgoRequestsResult {
  items: NgoRequestRecord[];
  nextToken?: string;
}
