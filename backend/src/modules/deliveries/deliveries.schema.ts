import { z } from 'zod';

export const deliveryIdParamSchema = z.object({
  id: z.string().trim().min(1, 'Delivery ID is required'),
});

export const createDeliveryBodySchema = z
  .object({
    requestId: z.string().trim().min(1, 'Request ID is required'),
  })
  .strict();

export const assignDeliveryBodySchema = z
  .object({
    volunteerId: z.string().trim().min(1, 'Volunteer ID is required'),
  })
  .strict();

export const listDeliveriesQuerySchema = z.object({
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

const discrepancyItemSchema = z.object({
  locationId: z.string().trim().min(1, 'Location ID is required'),
  category: z.string().trim().min(1, 'Category is required'),
  receivedQuantity: z
    .number()
    .int('Received quantity must be an integer')
    .min(0, 'Received quantity cannot be negative'),
  missingQuantity: z
    .number()
    .int('Missing quantity must be an integer')
    .min(0, 'Missing quantity cannot be negative'),
  notes: z.string().trim().max(300).optional(),
});

export const reportDiscrepancyBodySchema = z
  .object({
    reason: z
      .string()
      .trim()
      .min(1, 'Discrepancy reason is required')
      .max(500, 'Discrepancy reason cannot exceed 500 characters'),
    items: z
      .array(discrepancyItemSchema)
      .min(1, 'At least one discrepancy item is required'),
  })
  .strict()
  .superRefine((data, ctx) => {
    const seen = new Set<string>();
    data.items.forEach((item, index) => {
      const key = `${item.locationId}#${item.category}`;
      if (seen.has(key)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Duplicate discrepancy item for ${item.locationId} / ${item.category}`,
          path: ['items', index],
        });
      }
      seen.add(key);
    });
  });

export type ListDeliveriesQuery = z.infer<typeof listDeliveriesQuerySchema>;
export type ReportDiscrepancyBody = z.infer<typeof reportDiscrepancyBodySchema>;
