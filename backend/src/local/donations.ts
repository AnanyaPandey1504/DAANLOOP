import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { clothingCategorySchema, donationItemSchema, createDonationSchema, photoUploadSchema, type DonationItem } from '../modules/donations/donation.schema';
import { MAX_PHOTO_BYTES, sanitizeDonationPhoto } from '../modules/donations/photo';
import { fail, type LocalRequest } from './http';
import type { LocalDatabase } from './database';
import { buildAuditLogItem, type AuditLogEntry } from '../shared/audit';

const locationSeeds: { locationId: string; locationName: string; qrReference: string; active: boolean; storageNote?: string }[] = [
  { locationId: 'LOC-01', locationName: "Girls' Hostel", qrReference: 'qr_loc01_gh_main', active: true },
  { locationId: 'LOC-02', locationName: "Boys' Hostel", qrReference: 'qr_loc02_bh_main', active: true },
  { locationId: 'LOC-03', locationName: 'Residential Area', qrReference: 'qr_loc03_res_gate', active: true },
];

export const category = clothingCategorySchema;
export const item = donationItemSchema;
export type Item = DonationItem;
const draftInput = createDonationSchema;
const uploadInput = photoUploadSchema;
const maxUpload = MAX_PHOTO_BYTES;

export type Status = 'DRAFT' | 'PENDING_COLLECTION' | 'COLLECTED' | 'VERIFIED' | 'PARTIALLY_VERIFIED' | 'REJECTED';
export interface Donation {
  donationId: string;
  locationId: string;
  locationName: string;
  declaredItems: Item[];
  status: Status;
  submittedAt?: string;
  verifiedItems?: { category: string; usableQuantity: number; rejectedQuantity: number; reason?: string }[];
  verifiedAt?: string;
  verificationNote?: string;
  batchId?: string;
}

type UploadGrant = z.infer<typeof uploadInput> & { signature: string; expiresAt: number };
interface Draft {
  secret: string;
  expiresAt: number;
  grant?: UploadGrant;

}

export function createDonations(database: LocalDatabase, audits: Map<string, AuditLogEntry>, includePublicQrReference = false) {
  const locationTable = database.table<(typeof locationSeeds)[number]>('Locations', locationSeeds.map((row) => [row.locationId, { ...row }]));
  const locations = [...locationTable.values()];
  const records = database.table<Donation>('Donations');
  const drafts = database.table<Draft>('DonationDrafts');
  const photos = database.blobs('DonationPhotos');
  const draftPhotos = database.blobs('DraftPhotos');
  const tokens = database.table<Buffer>('TrackingTokens');
  const submissions = database.table<{ key: string; secretHash: string } | string>('DonationSubmissions');
  const pepper = database.pepper;
  const digestSecret = (value: string) => createHmac('sha256', pepper).update('draft:' + value).digest('hex');
  const equalDigest = (provided: string, expected: string) => {
    const a = Buffer.from(digestSecret(provided), 'hex');
    const b = Buffer.from(expected, 'hex');
    return a.length === b.length && timingSafeEqual(a, b);
  };
  const audit = (id: string, action: string) => {
    const entry = buildAuditLogItem({ entityType: 'DONATION', entityId: id, action, actorRole: 'ANONYMOUS_DONOR', actorId: 'anonymous' });
    audits.set(entry.auditId, entry);
  };
  const hash = (id: string, token: string) => createHmac('sha256', pepper).update(id + ':' + token).digest();

  function trackFields(record: Donation) {
    const { donationId, locationId, locationName, declaredItems, verifiedItems, status, submittedAt, verifiedAt, verificationNote } = record;
    return { donationId, locationId, locationName, declaredItems, ...(verifiedItems ? { verifiedItems } : {}), status, submittedAt, verifiedAt, verificationNote };
  }

  function resolveLocation(qrReference: string) {
    return locations.find((location) => location.active && location.qrReference === qrReference) ??
      fail(404, 'This QR code does not match an active drop point.');
  }

  async function handle(ctx: LocalRequest): Promise<unknown> {
    const { method, parts, req } = ctx;
    for (const [id, draft] of drafts) {
      if (draft.expiresAt <= Date.now()) {
        drafts.delete(id);
        draftPhotos.delete(id);
        records.delete(id);
      }
    }
    if (parts[0] === 'locations' && method === 'GET') {
      if (parts.length === 1) {
        return locations
          .filter((location) => location.active)
          .map(({ locationId, locationName, active, qrReference }) => (
            includePublicQrReference ? { locationId, locationName, active, qrReference } : { locationId, locationName, active }
          ));
      }
      if (parts.length === 3 && parts[1] === 'resolve') {
        const { locationId, locationName } = resolveLocation(parts[2]);
        return { locationId, locationName };
      }
    }
    if (parts[0] !== 'donations') return;
    if (method === 'POST' && parts.length === 1) {
      const input = draftInput.parse(await ctx.json());
      const { locationId, locationName } = resolveLocation(input.qrReference);
      const donationId = 'D-' + randomBytes(5).toString('hex').toUpperCase();
      const draftSecret = randomBytes(32).toString('base64url');
      drafts.set(donationId, { secret: digestSecret(draftSecret), expiresAt: Date.now() + 7_200_000 });
      records.set(donationId, { donationId, locationId, locationName, declaredItems: input.declaredItems, status: 'DRAFT' });
      audit(donationId, 'DONATION_DRAFT_CREATED');
      ctx.res.statusCode = 201;
      return { donationId, locationId, status: 'DRAFT', draftSecret };
    }
    if (method === 'POST' && parts.length === 2 && parts[1] === 'track') {
      const input = z.object({ donationId: z.string().max(100), trackingToken: z.string().min(1).max(256) }).parse(await ctx.json());
      const id = input.donationId.trim().toUpperCase();
      const digest = tokens.get(id);
      const match = timingSafeEqual(hash(id, input.trackingToken.trim()), digest ?? Buffer.alloc(32));
      const record = records.get(id);
      if (!match || !digest || !record) return fail(404, 'The donation ID or tracking token is incorrect.');
      return trackFields(record);
    }
    if (parts.length !== 3) return;
    const [, id, action] = parts;
    const record = records.get(id);
    const draft = drafts.get(id);
    if (method === 'POST' && action === 'submit' && submissions.has(id)) {
      const submission = submissions.get(id);
      const draftHeader = typeof req.headers['x-donation-draft'] === 'string' ? req.headers['x-donation-draft'] : '';
      const validSecret = typeof submission === 'object' && submission !== null
        ? equalDigest(draftHeader, submission.secretHash)
        : submission === req.headers['idempotency-key'];
      if (validSecret) {
        return fail(409, 'This donation was already submitted. Use the tracking token from your receipt.');
      }
      return fail(404, 'This draft is unavailable or has expired.');
    }
    if (!record || !draft) return fail(404, 'This draft is unavailable or has expired.');
    if (method === 'PUT' && action === 'local-upload') {
      const grant = draft.grant;
      if (!grant || grant.expiresAt <= Date.now() || !equalDigest(ctx.url.searchParams.get('signature') ?? '', grant.signature)) {
        return fail(403, 'This upload link is invalid or expired.');
      }
      if (req.headers['content-type'] !== grant.contentType) return fail(400, 'The photo type has changed.');
      const data = await ctx.read(maxUpload);
      if (data.length !== grant.contentLength) return fail(400, 'The photo size has changed.');
      const clean = await sanitizeDonationPhoto(data, grant.contentType).catch((error: Error) => fail(422, error.message));
      if (drafts.get(id) !== draft || draft.grant !== grant || grant.expiresAt <= Date.now()) return fail(409, 'The upload link has changed. Try again.');
      draftPhotos.set(id, clean);
      delete draft.grant;
      audit(id, 'DONATION_PHOTO_UPLOADED');
      return { uploaded: true };
    }
    if (typeof req.headers['x-donation-draft'] !== 'string' || !equalDigest(req.headers['x-donation-draft'], draft.secret)) return fail(404, 'This draft is unavailable or has expired.');
    if (method === 'POST' && action === 'photo-upload') {
      const input = uploadInput.parse(await ctx.json());
      if (drafts.get(id) !== draft) return fail(409, 'This donation was already submitted.');
      const signature = randomUUID();
      draft.grant = { ...input, signature: digestSecret(signature), expiresAt: Date.now() + 300_000 };
      draftPhotos.delete(id);
      return { uploadUrl: '/v1/donations/' + id + '/local-upload?signature=' + signature, photoKey: 'donations/' + id + '/photo.jpg', expiresInSeconds: 300 };
    }
    if (method === 'POST' && action === 'submit') {
      const key = z.string().uuid().parse(req.headers['idempotency-key']);
      if (!locations.some((location) => location.locationId === record.locationId && location.active)) return fail(409, 'This drop point is no longer accepting donations.');
      const photo = draftPhotos.get(id);
      if (!photo || draft.grant) return fail(400, 'Upload a valid photo before submitting.');
      const trackingToken = 'br_local_' + randomBytes(32).toString('base64url');
      const submittedAt = new Date().toISOString();
      Object.assign(record, { status: 'PENDING_COLLECTION', submittedAt });
      photos.set(id, photo);
      draftPhotos.delete(id);
      drafts.delete(id);
      tokens.set(id, hash(id, trackingToken));
      submissions.set(id, { key, secretHash: draft.secret });
      audit(id, 'DONATION_SUBMITTED');
      return { donationId: id, status: record.status, trackingToken, submittedAt };
    }
  }
  return { locations, records, photos, handle };
}
