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

export interface NgoRequestRecord {
  requestId: string;
  ngoId: string;
  requestedItems: RequestedClothingItem[];
  urgent: boolean;
  notes?: string;
  status: NgoRequestStatus;
  requestedAt: string;
  cancelledAt?: string;
  approvedItems?: RequestedClothingItem[];
  rejectionReason?: string;
  approvedAt?: string;
  deliveryId?: string;
}

export interface CreateNgoRequestPayload {
  requestedItems: RequestedClothingItem[];
  urgent?: boolean;
  notes?: string;
}

export interface ApiSuccessEnvelope<T> {
  data: T;
  meta?: {
    limit?: number;
    nextToken?: string;
  };
}

export const CLOTHING_CATEGORIES = [
  'WINTER_JACKETS',
  'BLANKETS',
  'SWEATERS',
  'THERMALS',
  'SHAWLS',
  'SOCKS',
  'SHIRTS',
  'JEANS',
  'TROUSERS',
  'KIDS_WEAR',
  'OTHER',
] as const;
