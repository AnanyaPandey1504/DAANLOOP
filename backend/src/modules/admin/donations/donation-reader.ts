import { DonationRepository } from '../../donations/donation.repository';
import { publicDonation } from '../../donations/donation.service';
import type { AdminDonationsReader } from './admin-donations.types';
import { ValidationError } from '../../../shared/errors';

export class DynamoAdminDonationsReader implements AdminDonationsReader {
  constructor(private readonly repository = new DonationRepository()) {}
  async listDonations(limit: number, nextToken?: string) {
    let cursor: Record<string, unknown> | undefined;
    if (nextToken) {
      try {
        cursor = JSON.parse(Buffer.from(nextToken, 'base64url').toString('utf8'));
        if (!cursor || typeof cursor.donationId !== 'string') throw new Error();
      } catch { throw new ValidationError('Invalid pagination cursor.'); }
    }
    const result = await this.repository.listSubmitted(limit, cursor);
    return { items: result.items.map((row) => ({ ...publicDonation(row), collectionBatchId: row.collectionBatchId })), ...(result.lastEvaluatedKey ? { nextToken: Buffer.from(JSON.stringify(result.lastEvaluatedKey)).toString('base64url') } : {}) };
  }
  async getDonationById(id: string) {
    const row = await this.repository.get(id);
    return row && row.status !== 'DRAFT' ? { ...publicDonation(row), collectionBatchId: row.collectionBatchId } : null;
  }
}
