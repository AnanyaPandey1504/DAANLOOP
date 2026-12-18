import { GetCommand, PutCommand, QueryCommand, ScanCommand, TransactWriteCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { getDynamoDbClient } from '../../shared/dynamodb';
import { requireEnv } from '../../shared/env';
import { ConflictError, NotFoundError } from '../../shared/errors';
import { auditWrite } from '../../shared/audit-repository';
import type { AuditLogEntry } from '../../shared/audit';
import type { DonationItem, PhotoContentType } from './donation.schema';

export interface LocationRecord {
  locationId: string;
  locationName: string;
  qrReference: string;
  active: boolean;
  storageNote?: string;
}
export interface DonationRecord {
  donationId: string;
  locationId: string;
  locationName: string;
  declaredItems: DonationItem[];
  status: 'DRAFT' | 'PENDING_COLLECTION' | 'COLLECTED' | 'VERIFIED' | 'PARTIALLY_VERIFIED' | 'REJECTED' | 'COMPLETED';
  createdAt: string;
  ttl?: number;
  draftSecretHash?: string;
  submissionSecretHash?: string;
  uploadKey?: string;
  uploadContentType?: PhotoContentType;
  uploadContentLength?: number;
  photoKey?: string;
  submittedAt?: string;
  statusSubmittedAt?: string;
  collectionBatchId?: string;
  verifiedItems?: { category: string; usableQuantity: number; rejectedQuantity: number; reason?: string }[];
  verifiedAt?: string;
  verificationNote?: string;
}

export const donationTable = () => requireEnv('DONATIONS_TABLE');
export const locationsTable = () => requireEnv('LOCATIONS_TABLE');

export function isConditionalFailure(error: unknown) {
  return ['ConditionalCheckFailedException', 'TransactionCanceledException'].includes((error as { name?: string } | undefined)?.name ?? '');
}

export class DonationRepository {
  async listLocations(): Promise<LocationRecord[]> {
    const result = await getDynamoDbClient().send(new ScanCommand({ TableName: locationsTable() }));
    return (result.Items ?? []) as LocationRecord[];
  }
  async getLocation(id: string): Promise<LocationRecord | undefined> {
    const result = await getDynamoDbClient().send(new GetCommand({ TableName: locationsTable(), Key: { locationId: id }, ConsistentRead: true }));
    return result.Item as LocationRecord | undefined;
  }
  async resolveLocation(reference: string) {
    const result = await getDynamoDbClient().send(new QueryCommand({
      TableName: locationsTable(), IndexName: 'QrReferenceIndex',
      KeyConditionExpression: 'qrReference = :reference', ExpressionAttributeValues: { ':reference': reference },
      Limit: 2,
    }));
    if (result.Items?.length !== 1) throw new NotFoundError('This QR code does not match an active drop point.');
    const location = await this.getLocation(result.Items[0].locationId as string);
    if (!location?.active || location.qrReference !== reference) throw new NotFoundError('This QR code does not match an active drop point.');
    return location;
  }
  async create(record: DonationRecord, audit: AuditLogEntry) {
    await getDynamoDbClient().send(new TransactWriteCommand({ TransactItems: [
      { ConditionCheck: { TableName: locationsTable(), Key: { locationId: record.locationId }, ConditionExpression: 'active = :active', ExpressionAttributeValues: { ':active': true } } },
      { Put: { TableName: donationTable(), Item: record, ConditionExpression: 'attribute_not_exists(donationId)' } },
      auditWrite(audit),
    ] }));
  }
  async get(id: string): Promise<DonationRecord | undefined> {
    const result = await getDynamoDbClient().send(new GetCommand({ TableName: donationTable(), Key: { donationId: id }, ConsistentRead: true }));
    return result.Item as DonationRecord | undefined;
  }
  async prepareUpload(record: DonationRecord, key: string, type: PhotoContentType, length: number) {
    try {
      await getDynamoDbClient().send(new UpdateCommand({
        TableName: donationTable(), Key: { donationId: record.donationId },
        UpdateExpression: 'SET uploadKey = :key, uploadContentType = :type, uploadContentLength = :length',
        ConditionExpression: '#s = :draft AND draftSecretHash = :hash AND #ttl > :now',
        ExpressionAttributeNames: { '#s': 'status', '#ttl': 'ttl' },
        ExpressionAttributeValues: { ':key': key, ':type': type, ':length': length, ':draft': 'DRAFT', ':hash': record.draftSecretHash, ':now': Math.floor(Date.now() / 1000) },
      }));
    } catch (error) {
      if (isConditionalFailure(error)) throw new ConflictError('The donation draft changed. Try again.');
      throw error;
    }
  }
  async submit(record: DonationRecord, photoKey: string, tokenHash: string, key: string, now: string, audit: AuditLogEntry) {
    await getDynamoDbClient().send(new TransactWriteCommand({ TransactItems: [
      { ConditionCheck: { TableName: locationsTable(), Key: { locationId: record.locationId }, ConditionExpression: 'active = :active', ExpressionAttributeValues: { ':active': true } } },
      { Update: {
        TableName: donationTable(), Key: { donationId: record.donationId },
        UpdateExpression: 'SET #s = :pending, photoKey = :photo, submittedAt = :submitted, statusSubmittedAt = :statusTime, submissionSecretHash = :hash REMOVE #ttl, draftSecretHash, uploadKey, uploadContentType, uploadContentLength',
        ConditionExpression: '#s = :draft AND uploadKey = :upload AND #ttl > :now AND draftSecretHash = :hash',
        ExpressionAttributeNames: { '#s': 'status', '#ttl': 'ttl' },
        ExpressionAttributeValues: {
          ':pending': 'PENDING_COLLECTION', ':photo': photoKey, ':submitted': now, ':statusTime': 'PENDING_COLLECTION#' + now,
          ':draft': 'DRAFT', ':upload': record.uploadKey, ':now': Math.floor(Date.now() / 1000), ':hash': record.draftSecretHash,
        },
      } },
      { Put: { TableName: requireEnv('TRACKING_TOKENS_TABLE'), Item: { tokenHash, donationId: record.donationId, createdAt: now }, ConditionExpression: 'attribute_not_exists(tokenHash)' } },
      { Put: {
        TableName: requireEnv('IDEMPOTENCY_KEYS_TABLE'),
        Item: { idempotencyKey: 'donation#' + record.donationId + '#' + key, operation: 'DONATION_SUBMIT', statusCode: 200, responseBody: JSON.stringify({ donationId: record.donationId, status: 'PENDING_COLLECTION' }), createdAt: now, ttl: Math.floor(Date.now() / 1000) + 86400 },
        ConditionExpression: 'attribute_not_exists(idempotencyKey)',
      } },
      auditWrite(audit),
    ] }));
  }
  async lookupToken(tokenHash: string, id: string) {
    const result = await getDynamoDbClient().send(new GetCommand({ TableName: requireEnv('TRACKING_TOKENS_TABLE'), Key: { tokenHash }, ConsistentRead: true }));
    return result.Item?.donationId === id && (!result.Item.expiresAt || Number(result.Item.expiresAt) > Math.floor(Date.now() / 1000));
  }
  async listAtLocation(locationId: string, pendingOnly = false) {
    const rows: DonationRecord[] = [];
    let cursor: Record<string, unknown> | undefined;
    do {
      const result = await getDynamoDbClient().send(new QueryCommand({
        TableName: donationTable(), IndexName: 'LocationStatusIndex',
        KeyConditionExpression: pendingOnly ? 'locationId = :location AND begins_with(statusSubmittedAt, :prefix)' : 'locationId = :location',
        ExpressionAttributeValues: { ':location': locationId, ...(pendingOnly ? { ':prefix': 'PENDING_COLLECTION#' } : {}) },
        ExclusiveStartKey: cursor,
      }));
      rows.push(...((result.Items ?? []) as DonationRecord[]));
      cursor = result.LastEvaluatedKey;
    } while (cursor);
    return rows.filter((row) => row.status !== 'DRAFT' && (!pendingOnly || !row.collectionBatchId));
  }
  async listSubmitted(limit = 100, cursor?: Record<string, unknown>) {
    const result = await getDynamoDbClient().send(new ScanCommand({
      TableName: donationTable(), FilterExpression: '#s <> :draft', ExpressionAttributeNames: { '#s': 'status' },
      ExpressionAttributeValues: { ':draft': 'DRAFT' }, Limit: limit, ExclusiveStartKey: cursor,
    }));
    return { items: (result.Items ?? []) as DonationRecord[], lastEvaluatedKey: result.LastEvaluatedKey };
  }
}
