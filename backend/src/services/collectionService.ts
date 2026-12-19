
import { canonicalJson } from '../shared/canonical-json';
import { ConflictError, NotFoundError, ValidationError } from '../shared/errors';
import type { DonationInspections } from '../validators/donation-inspections';
import { summarizeInspections } from '../validators/donation-inspections';

import type {
  CollectionBatch,
  CollectionBatchStatus,
  Donation,
  BatchVerification,
} from "../types/collection.types";

import type {
  BatchActor,
  CollectionRepository,
  DonationReader,
} from "../repositories/collectionRepository";

import type {
  CreateCollectionBatchInput,
  AssignCollectionBatchInput,
  VerifyBatchInput,
} from "../validators/collectionValidators";

export class CollectionService {
  constructor(
    private readonly collectionRepository: CollectionRepository,
    private readonly donationReader: DonationReader
  ) {}

  /**
   * Create a collection batch from pending donations
   * belonging to the same location.
   */
  async createBatch(
    input: CreateCollectionBatchInput,
    actor?: BatchActor
  ): Promise<CollectionBatch> {
    const donations: Donation[] = [];
    if (input.donationIds.length < 1 || input.donationIds.length > 80 || new Set(input.donationIds).size !== input.donationIds.length) {
      throw new ValidationError('Choose between 1 and 80 unique donations.');
    }

    for (const donationId of input.donationIds) {
      const donation =
        await this.donationReader.getDonation(donationId);

      if (!donation) {
        throw new Error(`Donation ${donationId} not found`);
      }

      if (donation.locationId !== input.locationId) {
        throw new Error(
          `Donation ${donationId} belongs to another location`
        );
      }

      if (
        donation.status !== "SUBMITTED" &&
        donation.status !== "PENDING_COLLECTION"
      ) {
        throw new Error(
          `Donation ${donationId} is not available for collection`
        );
      }

      donations.push(donation);
    }

    const batch: CollectionBatch = {
      batchId: crypto.randomUUID(),
      locationId: input.locationId,
      donationIds: input.donationIds,
      status: "CREATED",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    await this.collectionRepository.createBatch(batch, actor);

    return batch;
  }

  /**
   * Assign a volunteer to an existing collection batch.
   */
  async assignBatch(
    batchId: string,
    input: AssignCollectionBatchInput,
    actor?: BatchActor
  ): Promise<CollectionBatch> {
    const batch =
      await this.collectionRepository.assignVolunteer(
        batchId,
        input.volunteerId,
        actor
      );

    if (!batch) {
      throw new Error(
        "Batch not found or cannot be assigned in its current state"
      );
    }

    return batch;
  }

  async cancelBatch(batchId: string, actor?: BatchActor): Promise<CollectionBatch> {
    const batch = await this.collectionRepository.getBatch(batchId);
    if (!batch) throw new NotFoundError('Collection batch not found.');
    if (batch.status !== 'CREATED' && batch.status !== 'ASSIGNED') {
      throw new ConflictError('Only uncollected batches can be cancelled.');
    }
    const cancelled = await this.collectionRepository.cancelBatch(batchId, actor);
    if (!cancelled) throw new ConflictError('Batch status changed. Refresh and try again.');
    return cancelled;
  }

  /**
   * Confirm that a volunteer has collected the donations.
   */
  async collectBatch(
    batchId: string,
    volunteerId: string,
    actor?: BatchActor
  ): Promise<CollectionBatch> {
    const batch =
      await this.collectionRepository.getBatch(batchId);

    if (!batch) {
      throw new Error("Collection batch not found");
    }

    if (batch.assignedVolunteerId !== volunteerId) {
      throw new Error(
        "You are not assigned to this collection batch"
      );
    }

    if (batch.status !== "ASSIGNED") {
      throw new Error(
        "Only assigned batches can be marked as collected"
      );
    }

    const updatedBatch =
      await this.collectionRepository.updateBatchStatus(
        batchId,
        "ASSIGNED",
        "COLLECTED",
        actor
      );

    if (!updatedBatch) {
      throw new Error(
        "Batch status changed. Please refresh and try again"
      );
    }

    return updatedBatch;
  }

  async verifyDonations(batchId: string, volunteerId: string, inspections: DonationInspections, operationKey?: string, actor?: BatchActor) {
    const batch = await this.collectionRepository.getBatch(batchId);
    if (!batch) throw new Error('Collection batch not found');
    if (batch.assignedVolunteerId !== volunteerId) throw new Error('You are not assigned to this collection batch');
    if (operationKey && batch.verification?.operationKey === operationKey) {
      if (canonicalJson(batch.verification.inspections) !== canonicalJson(inspections)) throw new Error('Idempotency key conflict');
      return batch;
    }
    const donations = await Promise.all(batch.donationIds.map((id) => this.donationReader.getDonation(id)));
    if (donations.some((record) => !record)) throw new Error('Donation not found');
    const items = summarizeInspections(donations.map((record) => record!), inspections);
    return this.verifyBatch(batchId, volunteerId, { items }, inspections, operationKey, actor);
  }

  /**
   * Verify the collected items.
   */
  async verifyBatch(
    batchId: string,
    volunteerId: string,
    input: VerifyBatchInput,
    inspections?: DonationInspections,
    operationKey?: string,
    actor?: BatchActor
  ): Promise<CollectionBatch> {
    const batch =
      await this.collectionRepository.getBatch(batchId);

    if (!batch) {
      throw new Error("Collection batch not found");
    }

    if (batch.assignedVolunteerId !== volunteerId) {
      throw new Error(
        "You are not assigned to this collection batch"
      );
    }

    if (operationKey && batch.verification?.operationKey === operationKey) {
      if (canonicalJson(batch.verification.inspections ?? batch.verification.items) !== canonicalJson(inspections ?? input.items)) {
        throw new ConflictError('Idempotency key conflict');
      }
      return batch;
    }

    if (batch.status !== "COLLECTED") {
      throw new Error(
        "Only collected batches can be verified"
      );
    }

    const donations: Donation[] = [];

    for (const donationId of batch.donationIds) {
      const donation =
        await this.donationReader.getDonation(donationId);

      if (!donation) {
        throw new Error(`Donation ${donationId} not found`);
      }

      donations.push(donation);
    }

    // Calculate declared quantities from original donations.
    const declaredByCategory = new Map<string, number>();

    for (const donation of donations) {
      for (const item of donation.items) {
        const current =
          declaredByCategory.get(item.category) ?? 0;

        declaredByCategory.set(
          item.category,
          current + item.quantity
        );
      }
    }

    // Validate that verification quantities match declarations.
    const submittedCategories = new Set<string>();

    for (const item of input.items) {
      if (submittedCategories.has(item.category)) throw new ValidationError('Duplicate verification category: ' + item.category);
      if (![item.declaredQuantity, item.usableQuantity, item.rejectedQuantity].every((quantity) => Number.isSafeInteger(quantity) && quantity >= 0)) {
        throw new ValidationError('Verification quantities must be nonnegative integers.');
      }
      submittedCategories.add(item.category);

      const declared =
        declaredByCategory.get(item.category);

      if (declared === undefined) {
        throw new Error(
          `Unexpected category: ${item.category}`
        );
      }

      if (item.declaredQuantity !== declared) {
        throw new Error(
          `Declared quantity mismatch for ${item.category}`
        );
      }

      if (
        item.usableQuantity + item.rejectedQuantity !==
        item.declaredQuantity
      ) {
        throw new Error(
          `Usable and rejected quantities must equal declared quantity for ${item.category}`
        );
      }
    }

    // Every declared category must be verified.
    for (const category of declaredByCategory.keys()) {
      if (!submittedCategories.has(category)) {
        throw new Error(
          `Missing verification for category: ${category}`
        );
      }
    }

    const totalUsable = input.items.reduce(
      (sum, item) => sum + item.usableQuantity,
      0
    );

    const totalRejected = input.items.reduce(
      (sum, item) => sum + item.rejectedQuantity,
      0
    );

    const newStatus: CollectionBatchStatus =
      totalUsable === 0
        ? "VERIFIED"
        : totalRejected === 0
          ? "VERIFIED"
          : "PARTIALLY_VERIFIED";

    const verification: BatchVerification = {
      batchId,
      volunteerId,
      items: input.items,
      verifiedAt: new Date().toISOString(),
      discrepancyNotes: input.discrepancyNotes,
      ...(inspections ? { inspections } : {}),
      ...(operationKey ? { operationKey } : {}),
    };

    const updatedBatch =
      await this.collectionRepository.saveVerification(
        batchId,
        "COLLECTED",
        verification,
        newStatus,
        actor
      );

    if (!updatedBatch) {
      throw new Error(
        "Verification failed because the batch state changed"
      );
    }

    return updatedBatch;
  }
}
