
import type {
  CollectionBatch,
  CollectionBatchStatus,
  Donation,
  BatchVerification,
} from "../types/collection.types";

/**
 * Inventory quantities to add after successful collection verification.
 */
export interface InventoryIntakeAllocation {
  locationId: string;
  category: string;
  quantity: number;
}

/**
 * Collection batch data access contract.
 * Implementations can use temporary storage or DynamoDB.
 */
export interface CollectionRepository {
  getBatch(batchId: string): Promise<CollectionBatch | null>;

  createBatch(batch: CollectionBatch): Promise<void>;

  updateBatchStatus(
    batchId: string,
    expectedStatus: CollectionBatchStatus,
    newStatus: CollectionBatchStatus
  ): Promise<CollectionBatch | null>;

  assignVolunteer(
    batchId: string,
    volunteerId: string
  ): Promise<CollectionBatch | null>;

  /**
   * Cancel a CREATED or ASSIGNED batch.
   *
   * Implementations must atomically:
   * - Release all donation claims belonging to this batch.
   * - Change the batch status to CANCELLED.
   * - Ensure no partial changes occur.
   *
   * Returns null if the batch does not exist or cannot be cancelled.
   */
  cancelBatch(
    batchId: string
  ): Promise<CollectionBatch | null>;

  saveVerification(
    batchId: string,
    expectedStatus: CollectionBatchStatus,
    verification: BatchVerification,
    newStatus: CollectionBatchStatus
  ): Promise<CollectionBatch | null>;

  /**
   * Atomically save collection verification and add usable
   * quantities to AVAILABLE inventory.
   */
  saveVerificationAndIntake(
    batchId: string,
    expectedStatus: CollectionBatchStatus,
    verification: BatchVerification,
    newStatus: CollectionBatchStatus,
    inventoryIncrements: InventoryIntakeAllocation[],
    intakeFingerprint: string
  ): Promise<CollectionBatch | null>;

  getBatchesByVolunteer(
    volunteerId: string
  ): Promise<CollectionBatch[]>;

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

  getPendingDonations(): Promise<Donation[]>;
}
