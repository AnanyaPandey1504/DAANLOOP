
import type {
  CollectionBatch,
  CollectionBatchStatus,
  Donation,
  BatchVerification,
} from "../types/collection.types";

import type {
  CollectionRepository,
  DonationReader,
  InventoryIntakeAllocation,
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

  async getDonationDetails(
    donationId: string
  ): Promise<Donation | null> {
    return this.donationReader.getDonation(donationId);
  }

  async createBatch(
    input: CreateCollectionBatchInput
  ): Promise<CollectionBatch> {
    const donations: Donation[] = [];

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

      if (donation.status !== "PENDING_COLLECTION") {
        throw new Error(
          `Donation ${donationId} is not available for collection`
        );
      }

      donations.push(donation);
    }

    const now = new Date().toISOString();

    const batch: CollectionBatch = {
      batchId: crypto.randomUUID(),
      locationId: input.locationId,
      donationIds: input.donationIds,
      status: "CREATED",
      createdAt: now,
      updatedAt: now,
    };

    await this.collectionRepository.createBatch(batch);

    return batch;
  }

  async assignBatch(
    batchId: string,
    input: AssignCollectionBatchInput
  ): Promise<CollectionBatch> {
    const batch =
      await this.collectionRepository.assignVolunteer(
        batchId,
        input.volunteerId
      );

    if (!batch) {
      throw new Error(
        "Batch not found or cannot be assigned in its current state"
      );
    }

    return batch;
  }

  /**
   * Cancel a collection batch.
   * Only CREATED and ASSIGNED batches are eligible.
   * The repository atomically releases donation claims.
   */
  async cancelBatch(
    batchId: string
  ): Promise<CollectionBatch> {
    const normalizedBatchId = batchId.trim();

    if (!normalizedBatchId) {
      throw new Error("Batch ID is required");
    }

    const existingBatch =
      await this.collectionRepository.getBatch(
        normalizedBatchId
      );

    if (!existingBatch) {
      throw new Error("Collection batch not found");
    }

    const cancellableStatuses: CollectionBatchStatus[] = [
      "CREATED",
      "ASSIGNED",
    ];

    if (!cancellableStatuses.includes(existingBatch.status)) {
      throw new Error(
        `Batch cannot be cancelled in ${existingBatch.status} status`
      );
    }

    const cancelledBatch =
      await this.collectionRepository.cancelBatch(
        normalizedBatchId
      );

    if (!cancelledBatch) {
      throw new Error(
        "Batch could not be cancelled. Its status may have changed. Please refresh and try again."
      );
    }

    return cancelledBatch;
  }

  async collectBatch(
    batchId: string,
    volunteerId: string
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
        "COLLECTED"
      );

    if (!updatedBatch) {
      throw new Error(
        "Batch status changed. Please refresh and try again"
      );
    }

    return updatedBatch;
  }

  async getTasks(
    volunteerId: string
  ): Promise<CollectionBatch[]> {
    return this.collectionRepository.getBatchesByVolunteer(
      volunteerId
    );
  }

  private createVerificationFingerprint(
    batchId: string,
    volunteerId: string,
    input: VerifyBatchInput
  ): string {
    const canonicalItems = [...input.items]
      .map((item) => ({
        category: item.category.trim(),
        declaredQuantity: item.declaredQuantity,
        usableQuantity: item.usableQuantity,
        rejectedQuantity: item.rejectedQuantity,
      }))
      .sort((a, b) => a.category.localeCompare(b.category));

    return JSON.stringify({
      batchId,
      volunteerId,
      items: canonicalItems,
      discrepancyNotes: input.discrepancyNotes ?? null,
    });
  }

  async verifyBatch(
    batchId: string,
    volunteerId: string,
    input: VerifyBatchInput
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

    const isFirstVerification = batch.status === "COLLECTED";

    const isVerificationRetry =
      (batch.status === "VERIFIED" ||
        batch.status === "PARTIALLY_VERIFIED") &&
      batch.verification !== undefined;

    if (!isFirstVerification && !isVerificationRetry) {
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

    const submittedCategories = new Set<string>();

    for (const item of input.items) {
      const category = item.category.trim();
      submittedCategories.add(category);

      const declared =
        declaredByCategory.get(category);

      if (declared === undefined) {
        throw new Error(
          `Unexpected category: ${item.category}`
        );
      }

      if (item.declaredQuantity !== declared) {
        throw new Error(
          `Declared quantity mismatch for ${category}`
        );
      }

      if (
        item.usableQuantity + item.rejectedQuantity !==
        item.declaredQuantity
      ) {
        throw new Error(
          `Usable and rejected quantities must equal declared quantity for ${category}`
        );
      }
    }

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
    };

    const inventoryIncrements: InventoryIntakeAllocation[] =
      input.items
        .filter((item) => item.usableQuantity > 0)
        .map((item) => ({
          locationId: batch.locationId,
          category: item.category.trim(),
          quantity: item.usableQuantity,
        }));

    const intakeFingerprint =
      this.createVerificationFingerprint(
        batchId,
        volunteerId,
        input
      );

    const updatedBatch =
      await this.collectionRepository.saveVerificationAndIntake(
        batchId,
        "COLLECTED",
        verification,
        newStatus,
        inventoryIncrements,
        intakeFingerprint
      );

    if (!updatedBatch) {
      throw new Error(
        "Verification failed because the batch state changed"
      );
    }

    return updatedBatch;
  }
}
