import { z } from 'zod';
import { clothingCategorySchema } from '../modules/donations/donation.schema';
import type { DonationItem, VerificationItem } from '../types/collection.types';
import { ValidationError } from '../shared/errors';

export const donationInspectionSchema = z.object({
  donations: z.array(z.object({
    donationId: z.string().min(1).max(100),
    items: z.array(z.object({
      category: clothingCategorySchema, quantity: z.number().int().nonnegative(),
      rejected: z.number().int().nonnegative(), reason: z.string().trim().max(200).optional(),
    })).min(1).max(clothingCategorySchema.options.length),
  })).min(1).max(80),
});
export type DonationInspections = z.infer<typeof donationInspectionSchema>['donations'];

export function summarizeInspections(declared: { donationId: string; items: DonationItem[] }[], inspections: DonationInspections): VerificationItem[] {
  const submitted = new Map(inspections.map((row) => [row.donationId, row.items]));
  if (submitted.size !== inspections.length || inspections.length !== declared.length) throw new ValidationError('Verify every donation in the batch once.');
  const summary = new Map<string, VerificationItem>();
  for (const donation of declared) {
    const items = submitted.get(donation.donationId);
    if (!items || items.length !== donation.items.length || new Set(items.map((row) => row.category)).size !== items.length ||
      items.some((row) => row.quantity + row.rejected !== donation.items.find((item) => item.category === row.category)?.quantity || (row.rejected > 0 && !row.reason))) {
      throw new ValidationError('Account for all declared items and give a reason for rejected quantities.');
    }
    for (const row of items) {
      const total = summary.get(row.category) ?? { category: row.category, declaredQuantity: 0, usableQuantity: 0, rejectedQuantity: 0 };
      total.declaredQuantity += row.quantity + row.rejected;
      total.usableQuantity += row.quantity;
      total.rejectedQuantity += row.rejected;
      summary.set(row.category, total);
    }
  }
  return [...summary.values()];
}
