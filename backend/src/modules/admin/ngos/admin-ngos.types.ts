export interface NgoDirectoryEntry {
  ngoId: string;
  accountStatus?: string;
  organizationName?: string;
}

export interface NgoDirectoryPage {
  items: NgoDirectoryEntry[];
  nextToken?: string;
}

export interface NgoDirectoryProvider {
  listNgos(limit: number, nextToken?: string): Promise<NgoDirectoryPage>;
  getNgoById(ngoId: string): Promise<NgoDirectoryEntry | null>;
}

export interface AdminNgoSummary {
  ngoId: string;
  accountStatus?: string;
  organizationName?: string;
  totalRequests: number;
  pendingRequests: number;
  approvedRequests: number;
  partiallyApprovedRequests: number;
  rejectedRequests: number;
  activeDeliveries: number;
  completedDeliveries: number;
  lastActivityAt?: string;
}

export interface ListAdminNgosResult {
  items: NgoDirectoryEntry[];
  nextToken?: string;
}
