import { z } from 'zod';

export const requestedItemSchema = z.object({
  category: z.string().trim().min(1, 'Category is required'),
  quantity: z.coerce
    .number()
    .int('Quantity must be a whole number')
    .positive('Quantity must be greater than 0'),
});

export const createNgoRequestSchema = z
  .object({
    requestedItems: z
      .array(requestedItemSchema)
      .min(1, 'Add at least one clothing item'),
    urgent: z.boolean().default(false),
    notes: z
      .string()
      .trim()
      .max(500, 'Notes cannot exceed 500 characters')
      .optional(),
  })
  .superRefine((data, ctx) => {
    const seen = new Set<string>();
    data.requestedItems.forEach((item, index) => {
      if (seen.has(item.category)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Duplicate category: ${item.category}`,
          path: ['requestedItems', index, 'category'],
        });
      }
      seen.add(item.category);
    });
  });

export type CreateNgoRequestFormValues = z.infer<typeof createNgoRequestSchema>;
