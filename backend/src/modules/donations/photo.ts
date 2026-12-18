import sharp from 'sharp';
import { ValidationError } from '../../shared/errors';

export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
export const PHOTO_CONTENT_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type PhotoContentType = typeof PHOTO_CONTENT_TYPES[number];

export async function sanitizeDonationPhoto(data: Buffer, contentType: PhotoContentType): Promise<Buffer> {
  if (data.length === 0 || data.length > MAX_PHOTO_BYTES) throw new ValidationError('Choose a photo between 1 byte and 5 MB.');
  try {
    const image = sharp(data, { limitInputPixels: 64_000_000, failOn: 'error' });
    const metadata = await image.metadata();
    if (metadata.format !== contentType.slice(6) || (metadata.pages ?? 1) > 1) {
      throw new Error('Image format mismatch.');
    }
    // Auto-orient before re-encoding. Sharp omits metadata unless explicitly retained.
    const cleaned = await image.rotate().resize(1600, 1600, { fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#ffffff' }).jpeg({ quality: 85 }).toBuffer();
    if (!cleaned.length || cleaned.length > MAX_PHOTO_BYTES) throw new Error('Processed image is too large.');
    return cleaned;
  } catch {
    throw new ValidationError('The photo could not be decoded. Choose a valid static JPEG, PNG, or WebP image.');
  }
}
