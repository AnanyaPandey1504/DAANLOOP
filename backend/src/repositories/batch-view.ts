import type { DonationReader } from './collectionRepository';
import type { CollectionBatch } from '../types/collection.types';

export async function buildBatchView(batch: CollectionBatch, reader: DonationReader) {
  const detail = await Promise.all(batch.donationIds.map((id) => reader.getDonation(id)));
  return {
    ...batch,
    id: batch.batchId,
    assigned: Boolean(batch.assignedVolunteerId),
    inspections: batch.verification?.inspections,
    status: batch.status === 'ASSIGNED' ? 'CREATED' : batch.status === 'PARTIALLY_VERIFIED' ? 'VERIFIED' : batch.status,
    donations: detail.flatMap((row) => row ? [{ donationId: row.donationId, declaredItems: row.items }] : []),
  };
}
