// Run from the repository root with node --import tsx backend/src/scripts/seedSampleCollections.ts local
import { resolve } from 'node:path';
import { GetCommand, TransactWriteCommand } from '@aws-sdk/lib-dynamodb';
import { LocalDatabase } from '../local/database';
import { createDonations } from '../local/donations';
import { createInventory } from '../local/inventory';
import { buildAuditLogItem, type AuditLogEntry } from '../shared/audit';
import { auditWrite } from '../shared/audit-repository';
import { getDynamoDbClient } from '../shared/dynamodb';
import { stockWrites } from '../modules/inventory/stock-mutations';
import { summarizeInspections } from '../validators/donation-inspections';
import type { CollectionBatch } from '../types/collection.types';
import type { DonationItem } from '../modules/donations/donation.schema';

const samples: { locationId: string; items: DonationItem[] }[] = [
  { locationId: 'LOC-01', items: [
    { category: 'sweaters', quantity: 8 },
    { category: 'shawls', quantity: 6 },
    { category: 'jackets', quantity: 4 },
  ] },
  { locationId: 'LOC-02', items: [
    { category: 'shirts', quantity: 7 },
    { category: 'jeans', quantity: 5 },
    { category: 'jackets', quantity: 5 },
  ] },
  { locationId: 'LOC-03', items: [
    { category: 'kids_wear', quantity: 6 },
    { category: 'thermals', quantity: 5 },
    { category: 'trousers', quantity: 4 },
  ] },
];

function sampleCollection({ locationId, items }: typeof samples[number], locationName: string) {
  const suffix = locationId.slice(-2);
  const donationId = 'D-SAMPLE' + suffix;
  const batchId = 'SAMPLE-BATCH-' + suffix;
  const now = new Date().toISOString();
  const inspections = [{ donationId, items: items.map((item) => ({ ...item, rejected: 0 })) }];
  const summary = summarizeInspections([{ donationId, items }], inspections);
  const volunteerId = 'sample-volunteer';
  const donation = {
    donationId, locationId, locationName, declaredItems: items, status: 'VERIFIED' as const,
    createdAt: now, submittedAt: now, verifiedAt: now, verificationNote: 'Synthetic sample collection',
    verifiedItems: summary.map(({ category, usableQuantity, rejectedQuantity }) => ({
      category, usableQuantity, rejectedQuantity,
    })),
  };
  const batch = {
    batchId, locationId, donationIds: [donationId], assignedVolunteerId: volunteerId,
    synthetic: true, status: 'VERIFIED' as const, createdAt: now, updatedAt: now,
    verification: { batchId, volunteerId, verifiedAt: now, items: summary, inspections },
  };
  const audit = buildAuditLogItem({
    entityType: 'COLLECTION_BATCH', entityId: batchId, action: 'SAMPLE_COLLECTION_ADDED',
    actorRole: 'SYSTEM', actorId: 'sample-import', metadata: { locationId, donationId, items },
  });
  return { donation, batch, audit };
}

async function seedLocal() {
  const database = new LocalDatabase(process.env.DAANLOOP_LOCAL_DB || resolve(__dirname, '../../.local-data/blanket-run.sqlite'));
  try {
    await database.transaction(() => {
      const audits = database.table<AuditLogEntry>('AuditLogs');
      const { records, locations } = createDonations(database, audits);
      const batches = database.table<CollectionBatch>('CollectionBatches');
      const inventory = createInventory(database, locations.map((location) => location.locationId));
      for (const sample of samples) {
        const location = locations.find((row) => row.locationId === sample.locationId);
        if (!location) throw new Error('Unknown drop point ' + sample.locationId);
        const { donation, batch, audit } = sampleCollection(sample, location.locationName);
        if (batches.has(batch.batchId)) continue;
        if (records.has(donation.donationId)) throw new Error('Donation ID already exists.');
        records.set(donation.donationId, { ...donation, batchId: batch.batchId });
        batches.set(batch.batchId, batch);
        for (const item of sample.items) inventory.credit(sample.locationId, item.category, item.quantity);
        audits.set(audit.auditId, audit);
      }
      console.log('Available items:', inventory.rows().reduce((sum, row) => sum + row.available, 0));
    });
  } finally {
    await database.close();
  }
}

async function seedStaging() {
  process.env.AWS_REGION = 'ap-south-1';
  process.env.INVENTORY_TABLE_NAME = 'daanloop-staging-Inventory';
  process.env.AUDIT_LOGS_TABLE = 'daanloop-staging-AuditLogs';
  const client = getDynamoDbClient();
  const writes = [];
  for (const sample of samples) {
    const { Item: location } = await client.send(new GetCommand({
      TableName: 'daanloop-staging-Locations', Key: { locationId: sample.locationId }, ConsistentRead: true,
    }));
    if (!location) throw new Error('Unknown drop point ' + sample.locationId);
    const { donation, batch, audit } = sampleCollection(sample, location.locationName);
    const { Item: existing } = await client.send(new GetCommand({
      TableName: 'daanloop-staging-CollectionBatches', Key: { batchId: batch.batchId }, ConsistentRead: true,
    }));
    if (existing?.synthetic) continue;
    writes.push(
      { Put: {
        TableName: 'daanloop-staging-Donations', ConditionExpression: 'attribute_not_exists(donationId)',
        Item: { ...donation, collectionBatchId: batch.batchId, statusSubmittedAt: 'VERIFIED#' + donation.verifiedAt },
      } },
      { Put: {
        TableName: 'daanloop-staging-CollectionBatches', Item: batch, ConditionExpression: 'attribute_not_exists(batchId)',
      } },
      ...stockWrites(sample.items.map((item) => ({
        ...item, locationId: sample.locationId, status: 'AVAILABLE', delta: item.quantity,
      })), donation.verifiedAt),
      auditWrite(audit),
    );
  }
  if (writes.length) await client.send(new TransactWriteCommand({ TransactItems: writes }));
  console.log(writes.length ? 'Sample collections added.' : 'Sample collections already present.');
}

async function main() {
  const target = process.argv[2];
  if (target === 'local') return seedLocal();
  if (target === 'staging' && process.env.AWS_PROFILE) return seedStaging();
  throw new Error('Choose local or staging. Staging requires AWS_PROFILE.');
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
