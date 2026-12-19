import { GetCommand, QueryCommand, ScanCommand } from '@aws-sdk/lib-dynamodb';
import type { BatchActor, CollectionRepository, DonationReader } from './collectionRepository';
import type { CollectionBatch, CollectionBatchStatus, BatchVerification, Donation } from '../types/collection.types';
import { getDynamoDbClient } from '../shared/dynamodb';
import { requireEnv } from '../shared/env';
import { buildAuditLogItem } from '../shared/audit';
import { commitMutation, readOperation, type TransactionItem } from '../shared/transactions';
import { scanRows } from '../shared/read-all';
import { DonationRepository, donationTable } from '../modules/donations/donation.repository';
import { stockWrites } from '../modules/inventory/stock-mutations';

const table = () => requireEnv('COLLECTION_BATCHES_TABLE');

export class DynamoDBCollectionRepository implements CollectionRepository, DonationReader {
  private readonly reader = new DonationRepository();

  async getDonation(id: string): Promise<Donation | null> {
    const row = await this.reader.get(id);
    if (!row || row.status === 'DRAFT') return null;
    return { donationId: id, locationId: row.locationId, status: row.status, items: row.declaredItems, photoKey: row.photoKey };
  }

  async getDonationsByLocation(locationId: string): Promise<Donation[]> {
    const rows = await this.reader.listAtLocation(locationId, true);
    return rows.map((row) => ({ donationId: row.donationId, locationId: row.locationId, status: row.status as Donation['status'], items: row.declaredItems, photoKey: row.photoKey }));
  }
  async getBatch(batchId: string): Promise<CollectionBatch | null> {
    const result = await getDynamoDbClient().send(new GetCommand({ TableName: table(), Key: { batchId }, ConsistentRead: true }));
    return (result.Item as CollectionBatch | undefined) ?? null;
  }
  async createBatch(batch: CollectionBatch, actor?: BatchActor) {
    const writes: TransactionItem[] = [
      { Put: { TableName: table(), Item: batch, ConditionExpression: 'attribute_not_exists(batchId)' } },
      ...batch.donationIds.map((id) => ({ Update: {
        TableName: donationTable(), Key: { donationId: id },
        UpdateExpression: 'SET collectionBatchId = :batchId',
        ConditionExpression: 'attribute_not_exists(collectionBatchId) AND #s = :pending AND locationId = :location',
        ExpressionAttributeNames: { '#s': 'status' },
        ExpressionAttributeValues: { ':batchId': batch.batchId, ':pending': 'PENDING_COLLECTION', ':location': batch.locationId },
      } })),
    ];
    await commitMutation(writes, buildAuditLogItem({
      entityType: 'COLLECTION_BATCH',
      entityId: batch.batchId,
      action: 'BATCH_CREATED',
      actorId: actor?.actorId ?? 'system',
      actorRole: actor?.actorRole ?? 'SYSTEM',
    }), batch);
  }

  private batchWrite(batch: CollectionBatch, expected: CollectionBatchStatus): TransactionItem {
    return { Put: { TableName: table(), Item: batch, ConditionExpression: '#s = :expected', ExpressionAttributeNames: { '#s': 'status' }, ExpressionAttributeValues: { ':expected': expected } } };
  }

  async assignVolunteer(id: string, volunteerId: string, actor?: BatchActor) {
    const before = await this.getBatch(id);
    if (!before || before.status !== 'CREATED') return null;
    const updated: CollectionBatch = { ...before, assignedVolunteerId: volunteerId, status: 'ASSIGNED', updatedAt: new Date().toISOString() };
    return commitMutation([this.batchWrite(updated, 'CREATED')], buildAuditLogItem({
      entityType: 'COLLECTION_BATCH',
      entityId: id,
      action: 'BATCH_ASSIGNED',
      actorId: actor?.actorId ?? volunteerId,
      actorRole: actor?.actorRole ?? 'VOLUNTEER',
      metadata: { volunteerId },
    }), updated);
  }

  async cancelBatch(id: string, actor?: BatchActor) {
    const before = await this.getBatch(id);
    if (!before || (before.status !== 'CREATED' && before.status !== 'ASSIGNED')) return null;
    const updated: CollectionBatch = { ...before, status: 'CANCELLED', updatedAt: new Date().toISOString() };
    const writes: TransactionItem[] = [
      this.batchWrite(updated, before.status),
      ...before.donationIds.map((donationId) => ({ Update: {
        TableName: donationTable(), Key: { donationId },
        UpdateExpression: 'REMOVE collectionBatchId',
        ConditionExpression: 'collectionBatchId = :batch AND #s = :pending',
        ExpressionAttributeNames: { '#s': 'status' },
        ExpressionAttributeValues: { ':batch': id, ':pending': 'PENDING_COLLECTION' },
      } })),
    ];
    return commitMutation(writes, buildAuditLogItem({
      entityType: 'COLLECTION_BATCH', entityId: id, action: 'BATCH_CANCELLED',
      actorId: actor?.actorId ?? 'system', actorRole: actor?.actorRole ?? 'SYSTEM',
      metadata: { volunteerId: before.assignedVolunteerId },
    }), updated);
  }

  async updateBatchStatus(id: string, expected: CollectionBatchStatus, status: CollectionBatchStatus, actor?: BatchActor) {
    const before = await this.getBatch(id);
    if (!before || before.status !== expected) return null;
    const now = new Date().toISOString();
    const updated: CollectionBatch = { ...before, status, updatedAt: now };
    const writes: TransactionItem[] = [this.batchWrite(updated, expected)];
    if (status === 'COLLECTED') {
      for (const donationId of before.donationIds) {
        writes.push({ Update: {
          TableName: donationTable(), Key: { donationId },
          UpdateExpression: 'SET #s = :next, statusSubmittedAt = :statusTime',
          ConditionExpression: 'collectionBatchId = :batch AND #s = :prior',
          ExpressionAttributeNames: { '#s': 'status' },
          ExpressionAttributeValues: { ':next': 'COLLECTED', ':statusTime': 'COLLECTED#' + now, ':batch': id, ':prior': 'PENDING_COLLECTION' },
        } });
      }
    }
    return commitMutation(writes, buildAuditLogItem({
      entityType: 'COLLECTION_BATCH',
      entityId: id,
      action: 'BATCH_' + status,
      actorId: actor?.actorId ?? before.assignedVolunteerId ?? 'system',
      actorRole: actor?.actorRole ?? 'VOLUNTEER',
    }), updated);
  }

  async saveVerification(id: string, expected: CollectionBatchStatus, verification: BatchVerification, status: CollectionBatchStatus, actor?: BatchActor) {
    const auditActorId = actor?.actorId ?? verification.volunteerId;
    const auditActorRole = actor?.actorRole ?? 'VOLUNTEER';
    const operation = verification.operationKey ? {
      actorId: auditActorId, operation: 'BATCH_VERIFY#' + id,
      key: verification.operationKey, input: verification.inspections ?? verification.items,
    } : undefined;
    const before = await this.getBatch(id);
    if (!before || before.status !== expected) {
      return operation ? await readOperation<CollectionBatch>(operation) ?? null : null;
    }
    const updated: CollectionBatch = { ...before, status, verification, updatedAt: verification.verifiedAt };
    const writes = [
      this.batchWrite(updated, expected),
      ...stockWrites(verification.items.map((item) => ({ category: item.category, locationId: before.locationId, quantity: item.usableQuantity, delta: item.usableQuantity, status: 'AVAILABLE' as const })), verification.verifiedAt),
    ];
    for (const donationId of before.donationIds) {
      const inspection = verification.inspections?.find((item) => item.donationId === donationId);
      const rejected = inspection ? inspection.items.every((row) => row.quantity === 0) : verification.items.every((row) => row.usableQuantity === 0);
      const full = inspection ? inspection.items.every((row) => row.rejected === 0) : verification.items.every((row) => row.rejectedQuantity === 0);
      const donorStatus = rejected ? 'REJECTED' : full ? 'VERIFIED' : 'PARTIALLY_VERIFIED';
      const verifiedItems = inspection
        ? inspection.items.map((row) => ({
            category: row.category,
            usableQuantity: row.quantity,
            rejectedQuantity: row.rejected,
            ...(row.reason ? { reason: row.reason } : {}),
          }))
        : [];
      writes.push({ Update: {
        TableName: donationTable(), Key: { donationId },
        UpdateExpression: 'SET #s = :next, statusSubmittedAt = :statusTime, verifiedAt = :now, verificationNote = :note, verifiedItems = :verifiedItems',
        ConditionExpression: 'collectionBatchId = :batch AND #s = :prior',
        ExpressionAttributeNames: { '#s': 'status' },
        ExpressionAttributeValues: {
          ':next': donorStatus, ':statusTime': donorStatus + '#' + verification.verifiedAt, ':batch': id, ':prior': 'COLLECTED',
          ':now': verification.verifiedAt, ':note': 'Physically verified as part of a collection batch.', ':verifiedItems': verifiedItems,
        },
      } });
    }
    return commitMutation(writes, buildAuditLogItem({
      entityType: 'COLLECTION_BATCH', entityId: id, action: 'BATCH_VERIFIED',
      actorId: auditActorId, actorRole: auditActorRole, metadata: { items: verification.items },
    }), updated, operation);
  }

  async getBatchesByVolunteer(volunteerId: string) {
    const rows: CollectionBatch[] = [];
    let cursor: Record<string, unknown> | undefined;
    do {
      const result = await getDynamoDbClient().send(new QueryCommand({
        TableName: table(), IndexName: 'VolunteerBatchIndex',
        KeyConditionExpression: 'assignedVolunteerId = :id',
        ExpressionAttributeValues: { ':id': volunteerId },
        ExclusiveStartKey: cursor,
      }));
      rows.push(...((result.Items ?? []) as CollectionBatch[]));
      cursor = result.LastEvaluatedKey;
    } while (cursor);
    return rows;
  }

  async getBatchesByStatus(status: CollectionBatchStatus) {
    const rows: CollectionBatch[] = [];
    let cursor: Record<string, unknown> | undefined;
    do {
      const result = await getDynamoDbClient().send(new ScanCommand({
        TableName: table(), FilterExpression: '#status = :status', ExpressionAttributeNames: { '#status': 'status' },
        ExpressionAttributeValues: { ':status': status },
        ExclusiveStartKey: cursor,
      }));
      rows.push(...((result.Items ?? []) as CollectionBatch[]));
      cursor = result.LastEvaluatedKey;
    } while (cursor);
    return rows;
  }

  async listAllBatches() {
    return scanRows<CollectionBatch>(table());
  }
}
