
import { beforeEach, describe, expect, it, vi } from "vitest";

import { CollectionService } from "../../src/services/collectionService";

import type {
  CollectionBatch,
  Donation,
} from "../../src/types/collection.types";

import type {
  CollectionRepository,
  DonationReader,
} from "../../src/repositories/collectionRepository";

describe("CollectionService.verifyBatch", () => {
  const batch: CollectionBatch = {
    batchId: "batch-001",
    locationId: "location-001",
    donationIds: ["donation-001"],
    assignedVolunteerId: "volunteer-001",
    status: "COLLECTED",
    createdAt: "2026-01-01T10:00:00.000Z",
    updatedAt: "2026-01-01T10:00:00.000Z",
  };

  const donation: Donation = {
    donationId: "donation-001",
    locationId: "location-001",
    status: "PENDING_COLLECTION",
    items: [
      { category: "Clothes", quantity: 10 },
      { category: "Food", quantity: 5 },
    ],
  };

  let repository: {
    getBatch: ReturnType<typeof vi.fn>;
    saveVerificationAndIntake: ReturnType<typeof vi.fn>;
  };

  let donationReader: {
    getDonation: ReturnType<typeof vi.fn>;
  };

  let service: CollectionService;

  const validInput = {
    items: [
      {
        category: "Clothes",
        declaredQuantity: 10,
        usableQuantity: 8,
        rejectedQuantity: 2,
      },
      {
        category: "Food",
        declaredQuantity: 5,
        usableQuantity: 3,
        rejectedQuantity: 2,
      },
    ],
    discrepancyNotes: "Some items were damaged.",
  };

  beforeEach(() => {
    vi.clearAllMocks();

    repository = {
      getBatch: vi.fn().mockResolvedValue({ ...batch }),
      saveVerificationAndIntake: vi.fn().mockImplementation(
        async (
          batchId,
          _expectedStatus,
          verification,
          newStatus
        ) => ({
          ...batch,
          batchId,
          status: newStatus,
          verification,
        })
      ),
    };

    donationReader = {
      getDonation: vi.fn().mockResolvedValue({ ...donation }),
    };

    service = new CollectionService(
      repository as unknown as CollectionRepository,
      donationReader as unknown as DonationReader
    );
  });

  it("adds only usable quantities to AVAILABLE inventory", async () => {
    await service.verifyBatch(
      "batch-001",
      "volunteer-001",
      validInput
    );

    expect(
      repository.saveVerificationAndIntake
    ).toHaveBeenCalledTimes(1);

    const call =
      repository.saveVerificationAndIntake.mock.calls[0];

    expect(call[0]).toBe("batch-001");
    expect(call[1]).toBe("COLLECTED");

    expect(call[4]).toEqual([
      {
        locationId: "location-001",
        category: "Clothes",
        quantity: 8,
      },
      {
        locationId: "location-001",
        category: "Food",
        quantity: 3,
      },
    ]);
  });

  it("does not send rejected quantities to inventory", async () => {
    await service.verifyBatch(
      "batch-001",
      "volunteer-001",
      validInput
    );

    const inventoryIncrements =
      repository.saveVerificationAndIntake.mock.calls[0][4];

    expect(inventoryIncrements).not.toContainEqual(
      expect.objectContaining({ quantity: 2 })
    );

    expect(
      inventoryIncrements.reduce(
        (total: number, item: { quantity: number }) =>
          total + item.quantity,
        0
      )
    ).toBe(11);
  });

  it("allows an identical verification retry", async () => {
    const verifiedBatch = {
      ...batch,
      status: "PARTIALLY_VERIFIED" as const,
      verification: {
        batchId: "batch-001",
        volunteerId: "volunteer-001",
        items: validInput.items,
        verifiedAt: "2026-01-01T10:05:00.000Z",
      },
    };

    repository.getBatch
      .mockResolvedValueOnce({ ...batch })
      .mockResolvedValueOnce(verifiedBatch);

    repository.saveVerificationAndIntake.mockResolvedValue(
      verifiedBatch
    );

    const firstResult = await service.verifyBatch(
      "batch-001",
      "volunteer-001",
      validInput
    );

    const retryResult = await service.verifyBatch(
      "batch-001",
      "volunteer-001",
      validInput
    );

    expect(firstResult.status).toBe("PARTIALLY_VERIFIED");
    expect(retryResult.status).toBe("PARTIALLY_VERIFIED");

    expect(
      repository.saveVerificationAndIntake
    ).toHaveBeenCalledTimes(2);

    const firstFingerprint =
      repository.saveVerificationAndIntake.mock.calls[0][5];

    const retryFingerprint =
      repository.saveVerificationAndIntake.mock.calls[1][5];

    expect(retryFingerprint).toBe(firstFingerprint);
  });

  it("rejects a conflicting verification retry", async () => {
    const verifiedBatch = {
      ...batch,
      status: "PARTIALLY_VERIFIED" as const,
      verification: {
        batchId: "batch-001",
        volunteerId: "volunteer-001",
        items: validInput.items,
        verifiedAt: "2026-01-01T10:05:00.000Z",
      },
    };

    repository.getBatch
      .mockResolvedValueOnce({ ...batch })
      .mockResolvedValueOnce(verifiedBatch);

    repository.saveVerificationAndIntake
      .mockResolvedValueOnce(verifiedBatch)
      .mockRejectedValueOnce(
        new Error("Conflicting verification retry")
      );

    await service.verifyBatch(
      "batch-001",
      "volunteer-001",
      validInput
    );

    const conflictingInput = {
      ...validInput,
      items: [
        {
          category: "Clothes",
          declaredQuantity: 10,
          usableQuantity: 7,
          rejectedQuantity: 3,
        },
        {
          category: "Food",
          declaredQuantity: 5,
          usableQuantity: 3,
          rejectedQuantity: 2,
        },
      ],
    };

    await expect(
      service.verifyBatch(
        "batch-001",
        "volunteer-001",
        conflictingInput
      )
    ).rejects.toThrow("Conflicting verification retry");
  });

  it("rejects incorrect declared quantities", async () => {
    const invalidInput = {
      ...validInput,
      items: [
        {
          category: "Clothes",
          declaredQuantity: 9,
          usableQuantity: 7,
          rejectedQuantity: 2,
        },
        validInput.items[1],
      ],
    };

    await expect(
      service.verifyBatch(
        "batch-001",
        "volunteer-001",
        invalidInput
      )
    ).rejects.toThrow(
      "Declared quantity mismatch for Clothes"
    );

    expect(
      repository.saveVerificationAndIntake
    ).not.toHaveBeenCalled();
  });
});
