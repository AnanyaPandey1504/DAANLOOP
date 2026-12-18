export interface VolunteerDirectoryEntry {
  volunteerId: string;
  accountStatus?: string;
}

export interface VolunteerDirectoryPage {
  items: VolunteerDirectoryEntry[];
  nextToken?: string;
}

export interface VolunteerDirectoryProvider {
  listVolunteers(
    limit: number,
    nextToken?: string
  ): Promise<VolunteerDirectoryPage>;
  getVolunteerById(volunteerId: string): Promise<VolunteerDirectoryEntry | null>;
}

export interface VolunteerCollectionMetrics {
  assignedCollectionBatchesCount: number;
  completedCollectionsCount: number;
}

export interface VolunteerCollectionMetricsProvider {
  getVolunteerCollectionMetrics(
    volunteerId: string
  ): Promise<VolunteerCollectionMetrics>;
}

export interface AdminVolunteerSummary {
  volunteerId: string;
  accountStatus?: string;
  assignedDeliveriesCount: number;
  completedDeliveriesCount: number;
  assignedCollectionBatchesCount: number | null;
  completedCollectionsCount: number | null;
  lastDeliveryAt?: string;
  unavailableIntegrations: string[];
}

export interface ListAdminVolunteersResult {
  items: VolunteerDirectoryEntry[];
  nextToken?: string;
}
