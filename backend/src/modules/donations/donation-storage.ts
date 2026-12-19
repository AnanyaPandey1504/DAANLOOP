import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { GetObjectCommand, PutObjectCommand, DeleteObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { GetSecretValueCommand, SecretsManagerClient } from '@aws-sdk/client-secrets-manager';
import { getEnv, requireEnv } from '../../shared/env';
import { InternalError, NotFoundError, ValidationError } from '../../shared/errors';
import { MAX_PHOTO_BYTES, type PhotoContentType } from './donation.schema';

export const draftDigest = (secret: string) => createHash('sha256').update(secret).digest('hex');
export const randomSecret = () => randomBytes(32).toString('base64url');

export function validDraftSecret(provided: string, digest: string | undefined): boolean {
  if (!digest || !provided) return false;
  const actual = Buffer.from(draftDigest(provided), 'hex');
  const expected = Buffer.from(digest, 'hex');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

let pepper: Promise<Buffer> | undefined;
function getPepper(): Promise<Buffer> {
  if (!pepper) {
    pepper = (async () => {
      const client = new SecretsManagerClient({ region: getEnv().AWS_REGION });
      const value = await client.send(new GetSecretValueCommand({ SecretId: requireEnv('TOKEN_PEPPER_SECRET_ARN') }));
      const bytes = value.SecretBinary ? Buffer.from(value.SecretBinary) : Buffer.from(value.SecretString ?? '');
      if (bytes.length < 32) throw new InternalError('Tracking secret is not configured.');
      return bytes;
    })().catch((error) => { pepper = undefined; throw error; });
  }
  return pepper;
}
export async function trackingHash(token: string) {
  return createHmac('sha256', await getPepper()).update(token).digest('hex');
}

export class DonationPhotos {
  private readonly client = new S3Client({ region: getEnv().AWS_REGION, requestChecksumCalculation: 'WHEN_REQUIRED' });
  private get bucket() { return requireEnv('S3_PHOTOS_BUCKET'); }

  async presignUpload(key: string, contentType: PhotoContentType, contentLength: number) {
    return getSignedUrl(this.client, new PutObjectCommand({
      Bucket: this.bucket, Key: key, ContentType: contentType, ContentLength: contentLength,
    }), { expiresIn: 300, signableHeaders: new Set(['content-type', 'content-length']) });
  }

  async sanitizeUpload(stagingKey: string, expectedType: PhotoContentType, expectedLength: number, finalKey: string) {
    let uploaded;
    try {
      uploaded = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: stagingKey }));
    } catch (error) {
      if ((error as { name?: string }).name === 'NoSuchKey') throw new ValidationError('Upload a photo before submitting.');
      throw error;
    }
    if (!uploaded.Body || uploaded.ContentLength !== expectedLength || expectedLength > MAX_PHOTO_BYTES || uploaded.ContentType !== expectedType) {
      (uploaded.Body as NodeJS.ReadableStream & { destroy?: () => void } | undefined)?.destroy?.();
      throw new ValidationError('The uploaded photo does not match the requested type and size.');
    }
    const bytes = Buffer.from(await uploaded.Body.transformToByteArray());
    if (bytes.length !== expectedLength) throw new ValidationError('The uploaded photo size changed.');
    // Lazily load sharp only on the submit path so read/presign Lambdas stay native-binary-free.
    const { sanitizeDonationPhoto } = await import('./photo.js');
    const clean = await sanitizeDonationPhoto(bytes, expectedType);
    await this.client.send(new PutObjectCommand({ Bucket: this.bucket, Key: finalKey, Body: clean, ContentType: 'image/jpeg', ContentLength: clean.length }));
  }

  async presignRead(key: string) {
    if (!/^donations\/[A-Z0-9-]+\/[a-f0-9-]+\.jpg$/.test(key)) throw new NotFoundError('Photo unavailable.');
    return getSignedUrl(this.client, new GetObjectCommand({ Bucket: this.bucket, Key: key, ResponseCacheControl: 'no-store' }), { expiresIn: 300 });
  }

  async remove(key: string) {
    try {
      await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
    } catch {
      // Staging and unreferenced uploads are cleaned by the bucket lifecycle.
      console.error('Donation photo cleanup deferred.');
    }
  }
}
