import { z } from 'zod';

const requestedItemSchema = z.object({
  category: z.string().trim().min(1, 'Category is required'),
  quantity: z
    .number()
    .int('Quantity must be an integer')
    .positive('Quantity must be greater than 0'),
});

export const createNgoRequestSchema = z
  .object({
    requestedItems: z
      .array(requestedItemSchema)
      .min(1, 'At least one requested item is required'),
    urgent: z.boolean().optional(),
    notes: z.string().trim().max(500, 'Notes cannot exceed 500 characters').optional(),
  })
  .superRefine((data, ctx) => {
    const seen = new Set<string>();
    data.requestedItems.forEach((item, index) => {
      if (seen.has(item.category)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Duplicate clothing category: ${item.category}`,
          path: ['requestedItems', index, 'category'],
        });
      }
      seen.add(item.category);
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
