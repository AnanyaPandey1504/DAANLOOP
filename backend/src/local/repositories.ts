import type { CollectionRepository, DonationReader } from '../repositories/collectionRepository';
import type { CollectionBatch, CollectionBatchStatus, BatchVerification } from '../types/collection.types';
import { NgoRequestsRepository, type ApprovePendingRequestInput } from '../modules/ngo-requests/ngo-requests.repository';
import type { NgoRequestRecord } from '../modules/ngo-requests/ngo-requests.types';
import { DeliveriesRepository, type DeliveryPage } from '../modules/deliveries/deliveries.repository';
import type { DeliveryRecord, DeliveryStatus, DeliveryDiscrepancy } from '../modules/deliveries/deliveries.types';
import { NotificationsRepository } from '../modules/notifications/notifications.repository';
import type { NotificationRecord } from '../modules/notifications/notifications.types';
import type { Donation } from './donations';
import { fail } from './http';

export function page<T>(items: T[], limit: number, cursor: Record<string, unknown> | undefined, key: (item: T) => Record<string, unknown>) {
  const position = cursor ? items.findIndex((item) => JSON.stringify(key(item)) === JSON.stringify(cursor)) : -1;
  if (cursor && position < 0) return fail(400, 'Invalid pagination cursor.');
  const result = items.slice(position + 1, position + 1 + limit);
  return {
    items: result,
    ...(position + 1 + result.length < items.length ? { lastEvaluatedKey: key(result[result.length - 1]) } : {}),
  };
}

export class LocalCollectionRepository implements CollectionRepository, DonationReader {
  constructor(readonly batches: Map<string, CollectionBatch>, private readonly donations: Map<string, Donation>) {}
  async getDonation(id: string) {
    const record = this.donations.get(id);
    if (!record || record.status === 'DRAFT') return null;
    return { donationId: id, locationId: record.locationId, status: record.status, items: record.declaredItems };
  }
  async getDonationsByLocation(locationId: string) {
    const records = await Promise.all([...this.donations.values()].filter((row) => row.locationId === locationId).map((row) => this.getDonation(row.donationId)));
    return records.filter((record): record is NonNullable<typeof record> => record !== null);
  }
  async getBatch(id: string) { return this.batches.get(id) ?? null; }
  async createBatch(batch: CollectionBatch) {
    for (const id of batch.donationIds) {
      const record = this.donations.get(id);
      if (!record || record.batchId || record.status !== 'PENDING_COLLECTION' || record.locationId !== batch.locationId) {
        return fail(409, 'All selected donations must be unassigned and at the same location.');
      }
    }
    for (const id of batch.donationIds) this.donations.get(id)!.batchId = batch.batchId;
    this.batches.set(batch.batchId, batch);
  }
  async cancelBatch(id: string) {
    const batch = this.batches.get(id);
    if (!batch || (batch.status !== 'CREATED' && batch.status !== 'ASSIGNED')) return null;
    for (const donationId of batch.donationIds) {
      const record = this.donations.get(donationId);
      if (!record || record.batchId !== id || record.status !== 'PENDING_COLLECTION') return null;
    }
    for (const donationId of batch.donationIds) delete this.donations.get(donationId)!.batchId;
    batch.status = 'CANCELLED';
    batch.updatedAt = new Date().toISOString();
    return batch;
  }
  async updateBatchStatus(id: string, expected: CollectionBatchStatus, status: CollectionBatchStatus) {
    const batch = this.batches.get(id);
    if (!batch || batch.status !== expected) return null;
    batch.status = status;
    batch.updatedAt = new Date().toISOString();
    if (status === 'COLLECTED') for (const donationId of batch.donationIds) this.donations.get(donationId)!.status = 'COLLECTED';
    return batch;
  }
  async assignVolunteer(id: string, volunteerId: string) {
    const batch = this.batches.get(id);
    if (!batch || batch.status !== 'CREATED') return null;
    Object.assign(batch, { assignedVolunteerId: volunteerId, status: 'ASSIGNED', updatedAt: new Date().toISOString() });
    return batch;
  }
  async saveVerification(id: string, expected: CollectionBatchStatus, verification: BatchVerification, status: CollectionBatchStatus) {
    const batch = await this.updateBatchStatus(id, expected, status);
    if (batch) batch.verification = verification;
    return batch;
  }
  async getBatchesByVolunteer(id: string) { return [...this.batches.values()].filter((row) => row.assignedVolunteerId === id); }
  async getBatchesByStatus(status: CollectionBatchStatus) { return [...this.batches.values()].filter((row) => row.status === status); }
}

export class LocalNgoRequestsRepository extends NgoRequestsRepository {
  constructor(readonly requests: Map<string, NgoRequestRecord>) { super(); }
  override async createRequest(record: NgoRequestRecord) { this.requests.set(record.requestId, record); }
  override async getRequestById(id: string) { return this.requests.get(id) ?? null; }
  override async listRequestsByNgo(ngoId: string, limit: number, cursor?: Record<string, unknown>) {
    return page([...this.requests.values()].filter((row) => row.ngoId === ngoId).reverse(), limit, cursor,
      ({ requestId, ngoId, requestedAt }) => ({ requestId, ngoId, requestedAt }));
  }
  private pending(id: string, ngoId?: string) {
    const record = this.requests.get(id);
    if (!record || (ngoId && record.ngoId !== ngoId)) return fail(404, 'Request not found.');
    if (record.status !== 'PENDING') return fail(409, 'This request has already been reviewed.');
    return record;
  }
  override async cancelPendingRequest(id: string, ngoId: string, cancelledAt: string) {
    return Object.assign(this.pending(id, ngoId), { status: 'CANCELLED', cancelledAt });
  }
  override async rejectPendingRequest(id: string, rejectionReason: string, rejectedBy: string, rejectedAt: string) {
    return Object.assign(this.pending(id), { status: 'REJECTED', rejectionReason, rejectedBy, rejectedAt });
  }
  override async approvePendingRequest(input: ApprovePendingRequestInput) {
    return Object.assign(this.pending(input.requestId), input);
  }
}

export class LocalDeliveriesRepository extends DeliveriesRepository {
  constructor(readonly deliveries: Map<string, DeliveryRecord>, private readonly requests: Map<string, NgoRequestRecord>) { super(); }
  override async createDeliveryForRequest(record: DeliveryRecord) {
    if ([...this.deliveries.values()].some((row) => row.requestId === record.requestId)) return fail(409, 'A delivery already exists for this request.');
    this.deliveries.set(record.deliveryId, record);
    this.requests.get(record.requestId)!.deliveryId = record.deliveryId;
  }
  override async getDeliveryById(id: string) { return this.deliveries.get(id) ?? null; }
  private list(items: DeliveryRecord[], limit: number, cursor?: Record<string, unknown>): DeliveryPage {
    return page(items.reverse(), limit, cursor, ({ deliveryId }) => ({ deliveryId }));
  }
  override async listAllDeliveries(limit: number, cursor?: Record<string, unknown>) { return this.list([...this.deliveries.values()], limit, cursor); }
  override async listByNgo(id: string, limit: number, cursor?: Record<string, unknown>) {
    return page([...this.deliveries.values()].filter((row) => row.ngoId === id).reverse(), limit, cursor,
      ({ deliveryId, ngoId, createdAt }) => ({ deliveryId, ngoId, createdAt }));
  }
  override async listByVolunteer(id: string, limit: number, cursor?: Record<string, unknown>) {
    return page([...this.deliveries.values()].filter((row) => row.assignedVolunteerId === id).reverse(), limit, cursor,
      ({ deliveryId, assignedVolunteerId, createdAt }) => ({ deliveryId, assignedVolunteerId, createdAt }));
  }
  private transition(id: string, expected: DeliveryStatus, changes: Partial<DeliveryRecord>, now: string) {
    const row = this.deliveries.get(id);
    if (!row || row.status !== expected) return fail(409, 'This delivery is not ready for that action.');
    return Object.assign(row, changes, { updatedAt: now });
  }
  override async assignVolunteer(id: string, volunteerId: string, now: string) {
    return this.transition(id, 'PENDING_ASSIGNMENT', { status: 'ASSIGNED', assignedVolunteerId: volunteerId, assignedAt: now }, now);
  }
  private owned(id: string, actorId: string, field: 'assignedVolunteerId' | 'ngoId') {
    if (this.deliveries.get(id)?.[field] !== actorId) return fail(404, 'Delivery not found.');
  }
  override async markPickedUp(id: string, volunteerId: string, now: string) {
    this.owned(id, volunteerId, 'assignedVolunteerId');
    return this.transition(id, 'ASSIGNED', { status: 'PICKED_UP', pickedUpAt: now }, now);
  }
  override async markInTransit(id: string, volunteerId: string, now: string) {
    this.owned(id, volunteerId, 'assignedVolunteerId');
    return this.transition(id, 'PICKED_UP', { status: 'IN_TRANSIT', dispatchedAt: now }, now);
  }
  override async markDelivered(id: string, ngoId: string, now: string) {
    this.owned(id, ngoId, 'ngoId');
    const row = this.transition(id, 'IN_TRANSIT', { status: 'DELIVERED', confirmedAt: now }, now);
    this.requests.get(row.requestId)!.status = 'COMPLETED';
    return row;
  }
  override async markDiscrepancy(id: string, ngoId: string, discrepancy: DeliveryDiscrepancy, now: string) {
    this.owned(id, ngoId, 'ngoId');
    const row = this.transition(id, 'IN_TRANSIT', { status: 'DISCREPANCY', discrepancy, confirmedAt: now }, now);
    this.requests.get(row.requestId)!.status = 'COMPLETED';
    return row;
  }
}

export class LocalNotificationsRepository extends NotificationsRepository {
  constructor(private readonly records: Map<string, NotificationRecord>) { super(); }
  override async createNotificationIdempotent(record: NotificationRecord, _eventId: string) {
    if ([...this.records.values()].some((row) => row.deduplicationKey === record.deduplicationKey)) return false;
    this.records.set(record.notificationId, record);
    return true;
  }
  override async listNotifications(userId: string, limit: number, cursor?: Record<string, unknown>) {
    return page([...this.records.values()].filter((row) => row.recipientUserId === userId).reverse(), limit, cursor,
      ({ recipientUserId, sk }) => ({ recipientUserId, sk }));
  }
  override async markNotificationRead(userId: string, notificationId: string, readAt: string) {
    const row = this.records.get(notificationId);
    if (!row || row.recipientUserId !== userId) return fail(404, 'Notification not found.');
    row.isRead = true;
    row.readAt ??= readAt;
    return row;
  }
}
