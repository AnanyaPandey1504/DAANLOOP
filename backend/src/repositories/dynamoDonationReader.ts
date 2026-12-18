
import { DonationRepository } from "../modules/donations/donation.repository";

import type {
  DonationReader,
} from "./collectionRepository";

import type {
  Donation,
  DonationStatus,
} from "../types/collection.types";

import type {
  DonationRecord,
} from "../modules/donations/donation.repository";

function mapDonationStatus(
  status: DonationRecord["status"]
): DonationStatus | null {
  switch (status) {
    case "PENDING_COLLECTION":
    case "COLLECTED":
    case "VERIFIED":
    case "PARTIALLY_VERIFIED":
    case "REJECTED":
    case "COMPLETED":
      return status;

    case "DRAFT":
      return null;

    default:
      return null;
  }
}

function mapDonation(
  record: DonationRecord
): Donation | null {
  const status = mapDonationStatus(record.status);

  if (!status) {
    return null;
  }

  return {
    donationId: record.donationId,
    locationId: record.locationId,
    status,
    items: record.declaredItems.map((item) => ({
      category: item.category,
      quantity: item.quantity,
    })),
    ...(record.photoKey
      ? { photoKey: record.photoKey }
      : {}),
  };
}

export class DynamoDonationReader implements DonationReader {
  constructor(
    private readonly repository = new DonationRepository()
  ) {}

  async getDonation(
    donationId: string
  ): Promise<Donation | null> {
    const record: DonationRecord | undefined =
      await this.repository.get(donationId);

    if (!record) {
      return null;
    }

    return mapDonation(record);
  }

  async getDonationsByLocation(
    locationId: string
  ): Promise<Donation[]> {
    const records: DonationRecord[] =
      await this.repository.listAtLocation(locationId, true);

    const donations: Array<Donation | null> =
      records.map((record: DonationRecord) => mapDonation(record));

    return donations.filter(
      (donation: Donation | null): donation is Donation =>
        donation !== null
    );
  }

  async getPendingDonations(): Promise<Donation[]> {
    const locations = await this.repository.listLocations();

    const activeLocations = locations.filter(
      (location) => location.active
    );

    const donationGroups = await Promise.all(
      activeLocations.map((location) =>
        this.getDonationsByLocation(location.locationId)
      )
    );

    return donationGroups.flat();
  }
}
