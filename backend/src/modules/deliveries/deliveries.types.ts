import type { AuditLogEntry } from '../../shared/audit';
import type {
  RequestedClothingItem,
  ReservedAllocation,
} from '../ngo-requests/ngo-requests.types';

export type DeliveryStatus =
  | 'PENDING_ASSIGNMENT'
  | 'ASSIGNED'
  | 'PICKED_UP'
  | 'IN_TRANSIT'
  | 'DELIVERED'
  | 'DISCREPANCY';

export interface DeliveryDiscrepancyItem {
  locationId: string;
  category: string;
  expectedQuantity: number;
  receivedQuantity: number;
  missingQuantity: number;
  notes?: string;
}

export interface DeliveryDiscrepancy {
  reason: string;
  items: DeliveryDiscrepancyItem[];
  reportedAt: string;
  reportedBy: string;
}

export interface DeliveryRecord {
  deliveryId: string;
  requestId: string;
  ngoId: string;
  assignedVolunteerId?: string;
  status: DeliveryStatus;
  approvedItems: RequestedClothingItem[];
  reservedAllocations: ReservedAllocation[];
  createdAt: string;
  updatedAt: string;
  assignedAt?: string;
  pickedUpAt?: string;
  dispatchedAt?: string;
  confirmedAt?: string;
  discrepancy?: DeliveryDiscrepancy;
}

export interface DeliveryMutationResult {
  delivery: DeliveryRecord;
  auditLog: AuditLogEntry;
  inventorySyncPending: boolean;
}

export interface ListDeliveriesResult {
  items: DeliveryRecord[];
  nextToken?: string;
}
