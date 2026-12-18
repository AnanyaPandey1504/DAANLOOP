import type {
  RequestedClothingItem,
  ReservedAllocation,
} from '../ngo-requests/ngo-requests.types';

export type ApprovedItem = RequestedClothingItem;
export type StockAllocation = ReservedAllocation;

export type ApprovalType = 'APPROVED' | 'PARTIALLY_APPROVED';

export interface AdminApprovalInput {
  approvedItems: ApprovedItem[];
  allocations: StockAllocation[];
}

export interface ValidatedApprovalPlan {
  approvalType: ApprovalType;
  approvedItems: ApprovedItem[];
  allocations: StockAllocation[];
}
