
import type { UserRole } from "../shared/auth";
import type {
  CollectionBatch,
  CollectionBatchStatus,
  Donation,
  BatchVerification,
} from "../types/collection.types";

export interface BatchActor {
  actorId: string;
  actorRole: UserRole;
}

/**
 * Collection batch data access contract.
 * Implementations can use temporary storage or DynamoDB.
 */
export interface CollectionRepository {
  // Find a collection batch by ID
  getBatch(batchId: string): Promise<CollectionBatch | null>;

  // Create a new collection batch
  createBatch(batch: CollectionBatch, actor?: BatchActor): Promise<void>;

  // Update a batch only if its current status matches expectedStatus
  updateBatchStatus(
    batchId: string,
    expectedStatus: CollectionBatchStatus,
    newStatus: CollectionBatchStatus,
    actor?: BatchActor
  ): Promise<CollectionBatch | null>;

  // Assign a volunteer to a batch
  assignVolunteer(
    batchId: string,
    volunteerId: string,
    actor?: BatchActor
  ): Promise<CollectionBatch | null>;

  // Cancel an uncollected batch and release all its donation claims atomically.
  cancelBatch(batchId: string, actor?: BatchActor): Promise<CollectionBatch | null>;

  // Save verification results and update batch status
  saveVerification(
    batchId: string,
    expectedStatus: CollectionBatchStatus,
    verification: BatchVerification,
    newStatus: CollectionBatchStatus,
    actor?: BatchActor
  ): Promise<CollectionBatch | null>;

  // List batches assigned to a volunteer
  getBatchesByVolunteer(
    volunteerId: string
  ): Promise<CollectionBatch[]>;

  // List batches filtered by status
  getBatchesByStatus(
    status: CollectionBatchStatus
  ): Promise<CollectionBatch[]>;
}

/**
 * Read-only access to donations.
 * The Donations table belongs to Member 1.
 */
export interface DonationReader {
  getDonation(donationId: string): Promise<Donation | null>;

  getDonationsByLocation(
    locationId: string
  ): Promise<Donation[]>;
}
