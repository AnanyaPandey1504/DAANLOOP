import { randomBytes, randomUUID } from 'node:crypto';
import { buildAuditLogItem } from '../../shared/audit';
import { publishAuditEvent } from '../../shared/audit-repository';
import { ConflictError, NotFoundError, ValidationError } from '../../shared/errors';
import { DonationRepository, isConditionalFailure, type DonationRecord } from './donation.repository';
import { DonationPhotos, draftDigest, randomSecret, trackingHash, validDraftSecret } from './donation-storage';
import { createDonationSchema, photoUploadSchema, trackDonationSchema } from './donation.schema';
import type { z } from 'zod';

const auditEntry = (id: string, action: string) => buildAuditLogItem({ entityType: 'DONATION', entityId: id, action, actorId: 'anonymous', actorRole: 'ANONYMOUS_DONOR' });

export function publicLocation(location: { locationId: string; locationName: string; active: boolean }) {
  return { locationId: location.locationId, locationName: location.locationName, active: location.active };
}
export function publicDonation(record: DonationRecord) {
  const { donationId, locationId, locationName, status, declaredItems, verifiedItems, submittedAt, verifiedAt, verificationNote } = record;
  return { donationId, locationId, locationName, status, declaredItems, ...(verifiedItems ? { verifiedItems } : {}), submittedAt, verifiedAt, verificationNote };
}

export class DonationService {
  constructor(private readonly repository = new DonationRepository(), private readonly photos = new DonationPhotos()) {}

  async listLocations() { return (await this.repository.listLocations()).filter((row) => row.active).map(publicLocation); }
  async resolve(reference: string) { return publicLocation(await this.repository.resolveLocation(reference)); }

  async create(input: z.infer<typeof createDonationSchema>) {
    const location = await this.repository.resolveLocation(input.qrReference);
    const id = 'D-' + randomBytes(5).toString('hex').toUpperCase();
    const draftSecret = randomSecret();
    const record: DonationRecord = {
      donationId: id, locationId: location.locationId, locationName: location.locationName,
      status: 'DRAFT', declaredItems: input.declaredItems, createdAt: new Date().toISOString(),
      ttl: Math.floor(Date.now() / 1000) + 7200, draftSecretHash: draftDigest(draftSecret),
    };
    const audit = auditEntry(id, 'DONATION_DRAFT_CREATED');
    try {
      await this.repository.create(record, audit);
    } catch (error) {
      if (isConditionalFailure(error)) throw new ConflictError('Drop point changed. Refresh and try again.');
      throw error;
    }
    return { donationId: id, locationId: record.locationId, status: record.status, draftSecret };
  }

  private async draft(id: string, secret: string) {
    const record = await this.repository.get(id);
    if (!record || record.status !== 'DRAFT' || (record.ttl ?? 0) <= Math.floor(Date.now() / 1000) || !validDraftSecret(secret, record.draftSecretHash)) {
      throw new NotFoundError('This draft is unavailable or has expired.');
    }
    return record;
  }

  async upload(id: string, secret: string, input: z.infer<typeof photoUploadSchema>) {
    const record = await this.draft(id, secret);
    const key = 'staging/' + id + '/' + randomUUID();
    await this.repository.prepareUpload(record, key, input.contentType, input.contentLength);
    return { uploadUrl: await this.photos.presignUpload(key, input.contentType, input.contentLength), photoKey: key, expiresInSeconds: 300 };
  }

  async submit(id: string, secret: string, key: string) {
    const existing = await this.repository.get(id);
    if (existing && existing.status !== 'DRAFT') {
      if (validDraftSecret(secret, existing.submissionSecretHash)) throw new ConflictError('This donation was already submitted. Use the tracking token from your receipt.');
      throw new NotFoundError('This draft is unavailable or has expired.');
    }
    const record = await this.draft(id, secret);
    if (!record.uploadKey || !record.uploadContentType || !record.uploadContentLength) throw new ValidationError('Upload a photo before submitting.');
    const photoKey = 'donations/' + id + '/' + randomUUID() + '.jpg';
    await this.photos.sanitizeUpload(record.uploadKey, record.uploadContentType, record.uploadContentLength, photoKey);
    const trackingToken = 'br_live_' + randomSecret();
    const submittedAt = new Date().toISOString();
    const audit = auditEntry(id, 'DONATION_SUBMITTED');
    try {
      await this.repository.submit(record, photoKey, await trackingHash(trackingToken), key, submittedAt, audit);
    } catch (error) {
      if (isConditionalFailure(error)) {
        await this.photos.remove(photoKey);
        throw new ConflictError('Donation changed or was already submitted.');
      }
      // Do not delete an object whose transaction outcome may be unknown.
      throw error;
    }
    await this.photos.remove(record.uploadKey);
    await publishAuditEvent(audit);
    return { donationId: id, status: 'PENDING_COLLECTION', trackingToken, submittedAt };
  }

  async track(input: z.infer<typeof trackDonationSchema>) {
    const donationId = input.donationId.toUpperCase();
    if (!await this.repository.lookupToken(await trackingHash(input.trackingToken), donationId)) {
      throw new NotFoundError('The donation ID or tracking token is incorrect.');
    }
    const record = await this.repository.get(donationId);
    if (!record || record.status === 'DRAFT') throw new NotFoundError('The donation ID or tracking token is incorrect.');
    return publicDonation(record);
  }
}
