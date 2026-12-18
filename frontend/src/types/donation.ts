export type LocationId = 'LOC-01' | 'LOC-02' | 'LOC-03';

export type ClothingCategory =
  | 'shirts'
  | 'jeans'
  | 'trousers'
  | 'sweaters'
  | 'jackets'
  | 'blankets'
  | 'shawls'
  | 'kids_wear'
  | 'thermals'
  | 'socks'
  | 'other';

export type DonationStatus =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'PENDING_COLLECTION'
  | 'COLLECTED'
  | 'VERIFIED'
  | 'PARTIALLY_VERIFIED'
  | 'REJECTED'
  | 'COMPLETED';

export interface DropLocation {
  locationId: LocationId;
  locationName: string;
  qrReference: string;
  landmark: string;
  active: boolean;
  storageNote?: string;
}

export interface DonationItem {
  category: ClothingCategory;
  quantity: number;
}

export interface DonationTrackResponse {
  donationId: string;
  locationName: string;
  status: DonationStatus;
  declaredItems: DonationItem[];
  submittedAt: string;
  verifiedAt?: string;
  verificationNote?: string;
}
