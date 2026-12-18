
import { z } from "zod";

// Reusable ID validation
const idSchema = z.string().trim().min(1, "ID is required");

// 1. Create Collection Batch
export const createCollectionBatchSchema = z
  .object({
    locationId: idSchema,
    donationIds: z
      .array(idSchema)
      .min(1, "At least one donation is required")
      .max(80, "A collection batch can contain at most 80 donations")
      .refine(
        (ids) => new Set(ids).size === ids.length,
        "Duplicate donation IDs are not allowed"
      ),
  })
  .strict();

// 2. Assign Collection Batch to Volunteer
export const assignCollectionBatchSchema = z
  .object({
    volunteerId: idSchema,
  })
  .strict();

// 3. Confirm Collection
// The authenticated volunteer and collection timestamp
// should be obtained by the backend, not trusted from the client.
export const collectCollectionBatchSchema = z
  .object({})
  .strict();

// 4. Verify Collection Batch
export const verifyBatchSchema = z
  .object({
    items: z
      .array(
        z
          .object({
            category: z.string().trim().min(1, "Category is required"),

            declaredQuantity: z
              .number()
              .int()
              .nonnegative(),

            usableQuantity: z
              .number()
              .int()
              .nonnegative(),

            rejectedQuantity: z
              .number()
              .int()
              .nonnegative(),
          })
          .strict()
      )
      .min(1, "At least one item is required")
      .refine(
        (items) =>
          new Set(items.map((item) => item.category)).size === items.length,
        "Duplicate categories are not allowed"
      ),

    discrepancyNotes: z.string().trim().max(1000).optional(),
  })
  .strict();

// Export inferred request types
export type CreateCollectionBatchInput = z.infer<
  typeof createCollectionBatchSchema
>;

export type AssignCollectionBatchInput = z.infer<
  typeof assignCollectionBatchSchema
>;

export type CollectCollectionBatchInput = z.infer<
  typeof collectCollectionBatchSchema
>;

export type VerifyBatchInput = z.infer<typeof verifyBatchSchema>;
