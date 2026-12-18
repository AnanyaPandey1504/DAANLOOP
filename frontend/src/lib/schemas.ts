import { z } from 'zod';

export const clothingCategorySchema = z.enum([
  'shirts',
  'jeans',
  'trousers',
  'sweaters',
  'jackets',
  'blankets',
  'shawls',
  'kids_wear',
  'thermals',
  'socks',
  'other',
]);

export const donationItemSchema = z.object({
  category: clothingCategorySchema,
  quantity: z.number().int().min(1).max(500),
});

export const createDonationSchema = z.object({
  qrReference: z.string().min(4),
  declaredItems: z.array(donationItemSchema).min(1, 'Select at least one clothing item'),
});

export const trackDonationSchema = z.object({
  donationId: z
    .string()
    .trim()
    .regex(/^D-[A-Z0-9]{6,10}$/i, 'Format looks like D-8F31A2'),
  trackingToken: z.string().trim().min(8, 'Enter the private tracking token you saved'),
});

export type TrackDonationInput = z.infer<typeof trackDonationSchema>;
