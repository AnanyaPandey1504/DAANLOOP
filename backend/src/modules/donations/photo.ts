import sharp from 'sharp';
import { ValidationError } from '../../shared/errors';
import { MAX_PHOTO_BYTES, PHOTO_CONTENT_TYPES, type PhotoContentType } from './donation.schema';

export { MAX_PHOTO_BYTES, PHOTO_CONTENT_TYPES, type PhotoContentType };

function hasValidMagicBytes(data: Buffer, contentType: PhotoContentType): boolean {
  if (contentType === 'image/jpeg') {
    return data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;
  }
  if (contentType === 'image/png') {
    return (
      data.length >= 8 &&
      data[0] === 0x89 &&
      data[1] === 0x50 &&
      data[2] === 0x4e &&
      data[3] === 0x47 &&
      data[4] === 0x0d &&
      data[5] === 0x0a &&
      data[6] === 0x1a &&
      data[7] === 0x0a
    );
  }
  if (contentType === 'image/webp') {
    return (
      data.length >= 12 &&
      data.subarray(0, 4).toString('ascii') === 'RIFF' &&
      data.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

export async function sanitizeDonationPhoto(data: Buffer, contentType: PhotoContentType): Promise<Buffer> {
  if (data.length === 0 || data.length > MAX_PHOTO_BYTES) throw new ValidationError('Choose a photo between 1 byte and 5 MB.');
  if (!hasValidMagicBytes(data, contentType)) {
    throw new ValidationError('The photo file signature does not match the declared image type.');
  }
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
