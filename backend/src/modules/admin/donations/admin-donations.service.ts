import { InternalError, NotFoundError } from '../../../shared/errors';
import type { ListAdminDonationsQuery } from './admin-donations.schema';
import type {
  AdminDonationSummary,
  AdminDonationsReader,
  ListAdminDonationsResult,
} from './admin-donations.types';

export class AdminDonationsService {
  constructor(private readonly donationsReader?: AdminDonationsReader) {}

  async listDonations(
    query: ListAdminDonationsQuery
  ): Promise<ListAdminDonationsResult> {
    if (!this.donationsReader) {
      throw new InternalError(
        'Donations integration (Member 1) is not configured yet'
      );
    }
    return this.donationsReader.listDonations(query.limit, query.nextToken);
  }

  async getDonationById(donationId: string): Promise<AdminDonationSummary> {
    if (!this.donationsReader) {
      throw new InternalError(
        'Donations integration (Member 1) is not configured yet'
      );
    }
    const donation = await this.donationsReader.getDonationById(donationId);
    if (!donation) {
      throw new NotFoundError('Donation not found');
    }
    return donation;
  }
}
