import { z } from 'zod';

export const rejectNgoRequestParamSchema = z.object({
  id: z.string().trim().min(1, 'Request ID is required'),
});

export const rejectNgoRequestBodySchema = z.object({
  reason: z
    .string()
    .trim()
    .min(1, 'Rejection reason is required')
    .max(500, 'Rejection reason cannot exceed 500 characters'),
});

export type RejectNgoRequestBody = z.infer<typeof rejectNgoRequestBodySchema>;

export const approveNgoRequestParamSchema = z.object({
  id: z.string().trim().min(1, 'Request ID is required'),
});

const approvedItemSchema = z.object({
  category: z.string().trim().min(1, 'Category is required'),
  quantity: z
    .number()
    .int('Quantity must be an integer')
    .positive('Quantity must be greater than 0'),
});

const stockAllocationSchema = z.object({
  category: z.string().trim().min(1, 'Category is required'),
  locationId: z.string().trim().min(1, 'Location ID is required'),
  quantity: z
    .number()
    .int('Quantity must be an integer')
    .positive('Quantity must be greater than 0'),
});

export const approveNgoRequestBodySchema = z
  .object({
    approvedItems: z
      .array(approvedItemSchema)
      .min(1, 'At least one approved item is required'),
    allocations: z
      .array(stockAllocationSchema)
      .min(1, 'At least one stock allocation is required'),
  })
  .strict()
  .superRefine((data, ctx) => {
    const seenCategories = new Set<string>();
    data.approvedItems.forEach((item, index) => {
      if (seenCategories.has(item.category)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Duplicate approved category: ${item.category}`,
          path: ['approvedItems', index, 'category'],
        });
      }
      seenCategories.add(item.category);
    });

    const seenPairs = new Set<string>();
    data.allocations.forEach((alloc, index) => {
      const pairKey = `${alloc.category}#${alloc.locationId}`;
      if (seenPairs.has(pairKey)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Duplicate allocation for ${alloc.category} at ${alloc.locationId}`,
          path: ['allocations', index],
        });
      }
      seenPairs.add(pairKey);
    });
  });

export type ApproveNgoRequestBody = z.infer<typeof approveNgoRequestBodySchema>;
