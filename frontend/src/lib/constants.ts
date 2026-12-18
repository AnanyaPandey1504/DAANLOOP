import type { ClothingCategory, DonationStatus, DropLocation } from '@/types/donation';

export const DROP_LOCATIONS: DropLocation[] = [
  {
    locationId: 'LOC-01',
    locationName: "Girls' Hostel",
    qrReference: 'qr_loc01_gh_main',
    landmark: 'Ground Floor Common Room Lobby',
    active: true,
  },
  {
    locationId: 'LOC-02',
    locationName: "Boys' Hostel",
    qrReference: 'qr_loc02_bh_main',
    landmark: 'Block A Entrance Collection Bin',
    active: true,
  },
  {
    locationId: 'LOC-03',
    locationName: 'Residential Area',
    qrReference: 'qr_loc03_res_gate',
    landmark: 'Faculty Quarters Community Porch',
    active: true,
  },
];

export const CLOTHING_CATEGORIES: { value: ClothingCategory; label: string }[] = [
  { value: 'blankets', label: 'Blankets' },
  { value: 'sweaters', label: 'Sweaters' },
  { value: 'jackets', label: 'Jackets' },
  { value: 'shawls', label: 'Shawls' },
  { value: 'jeans', label: 'Jeans' },
  { value: 'shirts', label: 'Shirts' },
  { value: 'trousers', label: 'Trousers' },
  { value: 'kids_wear', label: "Kids' Wear" },
  { value: 'thermals', label: 'Thermals' },
  { value: 'socks', label: 'Socks' },
  { value: 'other', label: 'Other' },
];

export const DONATION_STATUS_META: Record<
  DonationStatus,
  { label: string; tone: 'neutral' | 'amber' | 'indigo' | 'teal' | 'red' }
> = {
  DRAFT: { label: 'Draft', tone: 'neutral' },
  SUBMITTED: { label: 'Submitted', tone: 'amber' },
  PENDING_COLLECTION: { label: 'Pending Collection', tone: 'amber' },
  COLLECTED: { label: 'Collected', tone: 'indigo' },
  VERIFIED: { label: 'Verified', tone: 'teal' },
  PARTIALLY_VERIFIED: { label: 'Partially Verified', tone: 'amber' },
  REJECTED: { label: 'Rejected', tone: 'red' },
  COMPLETED: { label: 'In Verified Inventory', tone: 'teal' },
};
