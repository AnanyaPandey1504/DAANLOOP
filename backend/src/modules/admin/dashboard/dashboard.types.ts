export interface DonationMetrics {
  totalDonations: number;
  pendingDonations: number;
  verifiedDonations: number;
  rejectedDonations: number;
}

export interface InventoryMetrics {
  totalAvailableInventory: number;
  totalReservedInventory: number;
}

export interface UserDirectoryMetrics {
  totalRegisteredNgos: number;
  totalRegisteredVolunteers: number;
}

export interface DonationMetricsProvider {
  getDonationMetrics(): Promise<DonationMetrics>;
}

export interface InventoryMetricsProvider {
  getInventoryMetrics(): Promise<InventoryMetrics>;
}

export interface UserDirectoryMetricsProvider {
  getUserDirectoryMetrics(): Promise<UserDirectoryMetrics>;
}

export interface AdminDashboardSummary {
  donations: DonationMetrics | null;
  inventory: InventoryMetrics | null;
  ngoRequests: {
    pending: number;
    approved: number;
    partiallyApproved: number;
    rejected: number;
  };
  deliveries: {
    active: number;
    completed: number;
  };
  users: UserDirectoryMetrics | null;
  unavailableIntegrations: string[];
  generatedAt: string;
}
