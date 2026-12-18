import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { spawn } from 'node:child_process';
import { z } from 'zod';
import { fail, type LocalRequest } from './http';

const locationSeeds = [
  { locationId: 'LOC-01', locationName: "Girls' Hostel", qrReference: 'qr_loc01_gh_main', active: true },
  { locationId: 'LOC-02', locationName: "Boys' Hostel", qrReference: 'qr_loc02_bh_main', active: true },
  { locationId: 'LOC-03', locationName: 'Residential Area', qrReference: 'qr_loc03_res_gate', active: true },
];

export const category = z.enum(['shirts', 'jeans', 'trousers', 'sweaters', 'jackets', 'blankets', 'shawls', 'kids_wear', 'other']);
export const item = z.object({ category, quantity: z.number().int().min(1).max(500) });
export type Item = z.infer<typeof item>;
const draftInput = z.object({ qrReference: z.string().max(100), declaredItems: z.array(item).min(1).max(category.options.length) })
  .refine(({ declaredItems }) => new Set(declaredItems.map(({ category }) => category)).size === declaredItems.length, 'Use each category once.');
const extensions = { 'image/jpeg': 'jpeg', 'image/png': 'png', 'image/webp': 'webp' } as const;
const maxUpload = 5 * 1024 * 1024;
const uploadInput = z.object({ contentType: z.enum(['image/jpeg', 'image/png', 'image/webp']), contentLength: z.number().int().min(1).max(maxUpload) });

type Status = 'DRAFT' | 'PENDING_COLLECTION' | 'COLLECTED' | 'VERIFIED' | 'PARTIALLY_VERIFIED' | 'REJECTED';
export interface Donation {
  donationId: string;
  locationId: string;
  locationName: string;
  declaredItems: Item[];
  status: Status;
  submittedAt?: string;
  verifiedAt?: string;
  verificationNote?: string;
  batchId?: string;
}

type UploadGrant = z.infer<typeof uploadInput> & { signature: string; expiresAt: number };
interface Draft {
  secret: string;
  expiresAt: number;
  grant?: UploadGrant;
  photo?: Buffer;
}

function sanitizePhoto(data: Buffer, format: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const process = spawn('convert', [
      '-limit', 'memory', '128MiB', '-limit', 'map', '128MiB', '-limit', 'disk', '0',
      '-limit', 'width', '8KP', '-limit', 'height', '8KP', '-limit', 'thread', '1',
      format + ':-[0]', '-auto-orient', '-strip', '-resize', '1600x1600>', '-quality', '85', 'jpeg:-',
    ], { stdio: ['pipe', 'pipe', 'ignore'] });
    const chunks: Buffer[] = [];
    let bytes = 0;
    const timeout = setTimeout(() => process.kill('SIGKILL'), 8_000);
    process.stdout.on('data', (chunk: Buffer) => {
      bytes += chunk.length;
      if (bytes > maxUpload) process.kill('SIGKILL');
      else chunks.push(chunk);
    });
    process.stdin.on('error', () => { /* Decoder exit is reported below. */ });
    process.on('error', () => {
      clearTimeout(timeout);
      reject(new Error('Local photo processing requires ImageMagick (convert).'));
    });
    process.on('close', (code) => {
      clearTimeout(timeout);
      if (code === 0 && bytes > 0) resolve(Buffer.concat(chunks));
      else reject(new Error('The photo could not be decoded. Choose a valid JPEG, PNG, or WebP image.'));
    });
    process.stdin.end(data);
  });
}

export function createDonations() {
  const locations = locationSeeds.map((location) => ({ ...location }));
  const records = new Map<string, Donation>();
  const drafts = new Map<string, Draft>();
  const photos = new Map<string, Buffer>();
  const tokens = new Map<string, Buffer>();
  const submissions = new Map<string, string>();
  const pepper = randomBytes(32);
  const hash = (id: string, token: string) => createHmac('sha256', pepper).update(id + ':' + token).digest();

  function trackFields(record: Donation) {
    const { donationId, locationName, declaredItems, status, submittedAt, verifiedAt, verificationNote } = record;
    return { donationId, locationName, declaredItems, status, submittedAt, verifiedAt, verificationNote };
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
        records.delete(id);
      }
    }
    if (parts[0] === 'locations' && method === 'GET') {
      if (parts.length === 1) return locations.filter((location) => location.active).map(({ locationId, locationName, active }) => ({ locationId, locationName, active }));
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
      drafts.set(donationId, { secret: draftSecret, expiresAt: Date.now() + 7_200_000 });
      records.set(donationId, { donationId, locationId, locationName, declaredItems: input.declaredItems, status: 'DRAFT' });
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
    if (method === 'POST' && action === 'submit' && submissions.get(id) === req.headers['idempotency-key'] && submissions.has(id)) {
      return fail(409, 'This donation was already submitted. Use the tracking token from your receipt.');
    }
    if (!record || !draft) return fail(404, 'This draft is unavailable or has expired.');
    if (method === 'PUT' && action === 'local-upload') {
      const grant = draft.grant;
      if (!grant || grant.expiresAt <= Date.now() || ctx.url.searchParams.get('signature') !== grant.signature) {
        return fail(403, 'This upload link is invalid or expired.');
      }
      if (req.headers['content-type'] !== grant.contentType) return fail(400, 'The photo type has changed.');
      const data = await ctx.read(maxUpload);
      if (data.length !== grant.contentLength) return fail(400, 'The photo size has changed.');
      const clean = await sanitizePhoto(data, extensions[grant.contentType]).catch((error: Error) => fail(422, error.message));
      if (drafts.get(id) !== draft || draft.grant !== grant || grant.expiresAt <= Date.now()) return fail(409, 'The upload link has changed. Try again.');
      draft.photo = clean;
      delete draft.grant;
      return { uploaded: true };
    }
    if (req.headers['x-donation-draft'] !== draft.secret) return fail(404, 'This draft is unavailable or has expired.');
    if (method === 'POST' && action === 'photo-upload') {
      const input = uploadInput.parse(await ctx.json());
      if (drafts.get(id) !== draft) return fail(409, 'This donation was already submitted.');
      const signature = randomUUID();
      draft.grant = { ...input, signature, expiresAt: Date.now() + 300_000 };
      delete draft.photo;
      return { uploadUrl: '/v1/donations/' + id + '/local-upload?signature=' + signature, photoKey: 'donations/' + id + '/photo.jpg', expiresInSeconds: 300 };
    }
    if (method === 'POST' && action === 'submit') {
      const key = z.string().uuid().parse(req.headers['idempotency-key']);
      if (!locations.some((location) => location.locationId === record.locationId && location.active)) return fail(409, 'This drop point is no longer accepting donations.');
      if (!draft.photo || draft.grant) return fail(400, 'Upload a valid photo before submitting.');
      const trackingToken = 'br_local_' + randomBytes(32).toString('base64url');
      const submittedAt = new Date().toISOString();
      Object.assign(record, { status: 'PENDING_COLLECTION', submittedAt });
      photos.set(id, draft.photo);
      drafts.delete(id);
      tokens.set(id, hash(id, trackingToken));
      submissions.set(id, key);
      return { donationId: id, status: record.status, trackingToken, submittedAt };
    }
  }
  return { locations, records, photos, handle };
}
