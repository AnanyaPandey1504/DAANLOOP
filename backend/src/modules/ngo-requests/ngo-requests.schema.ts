import { z } from 'zod';
import { clothingCategorySchema } from '../donations/donation.schema';

function normalizeCategoryKey(raw: string): string {
  const trimmed = raw.trim();
  const lowered = trimmed.toUpperCase() === 'WINTER_JACKETS' ? 'jackets' : trimmed.toLowerCase();
  const parsed = clothingCategorySchema.safeParse(lowered);
  return parsed.success ? parsed.data : lowered;
}

const requestedItemSchema = z.object({
  category: z.string().trim().min(1, 'Category is required').max(64, 'Category name is too long'),
  quantity: z
    .number()
    .int('Quantity must be an integer')
    .positive('Quantity must be greater than 0')
    .max(10_000, 'Quantity cannot exceed 10000'),
});

export const createNgoRequestSchema = z
  .object({
    requestedItems: z
      .array(requestedItemSchema)
      .min(1, 'At least one requested item is required')
      .max(50, 'Cannot request more than 50 categories at once'),
    urgent: z.boolean().optional(),
    notes: z.string().trim().max(500, 'Notes cannot exceed 500 characters').optional(),
  })
  .superRefine((data, ctx) => {
    const seen = new Set<string>();
    data.requestedItems.forEach((item, index) => {
      const normalized = normalizeCategoryKey(item.category);
      if (seen.has(normalized)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Duplicate clothing category: ${item.category}`,
          path: ['requestedItems', index, 'category'],
        });
      }
      seen.add(normalized);
    });
  });

export type CreateNgoRequestInput = z.infer<typeof createNgoRequestSchema>;

export const listNgoRequestsQuerySchema = z.object({
  limit: z.coerce
    .number()
    .int('limit must be an integer')
    .min(1, 'limit must be at least 1')
    .max(100, 'limit cannot exceed 100')
    .optional()
    .default(20),
  nextToken: z
    .string()
    .trim()
    .min(1, 'nextToken cannot be empty')
    .max(512, 'nextToken is too large')
    .optional(),
});

export type ListNgoRequestsQuery = z.infer<typeof listNgoRequestsQuerySchema>;

export const ngoRequestIdParamSchema = z.object({
  id: z.string().trim().min(1, 'Request ID is required'),
});
