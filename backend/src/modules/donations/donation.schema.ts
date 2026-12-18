import { z } from 'zod';

export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
export const PHOTO_CONTENT_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type PhotoContentType = typeof PHOTO_CONTENT_TYPES[number];

export const clothingCategorySchema = z.enum(['shirts', 'jeans', 'trousers', 'sweaters', 'jackets', 'blankets', 'shawls', 'kids_wear', 'thermals', 'socks', 'other']);
export const donationItemSchema = z.object({ category: clothingCategorySchema, quantity: z.number().int().min(1).max(500) });
export const createDonationSchema = z.object({
  qrReference: z.string().regex(/^[A-Za-z0-9_-]{4,100}$/),
  declaredItems: z.array(donationItemSchema).min(1).max(clothingCategorySchema.options.length),
}).refine(({ declaredItems }) => new Set(declaredItems.map(({ category }) => category)).size === declaredItems.length, 'Use each category once.');
export const photoUploadSchema = z.object({ contentType: z.enum(PHOTO_CONTENT_TYPES), contentLength: z.number().int().min(1).max(MAX_PHOTO_BYTES) });
export const trackDonationSchema = z.object({ donationId: z.string().trim().regex(/^D-[A-Z0-9]{6,10}$/i), trackingToken: z.string().trim().min(1).max(256) });
export const donationIdSchema = z.string().regex(/^D-[A-Z0-9]{6,10}$/);
export type DonationItem = z.infer<typeof donationItemSchema>;
