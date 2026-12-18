
import { z } from "zod";

// Reusable validation
const categorySchema = z
  .string()
  .trim()
  .min(1, "Category is required");

const locationIdSchema = z
  .string()
  .trim()
  .min(1, "Location ID is required");

const inventoryStatusSchema = z.enum([
  "AVAILABLE",
  "RESERVED",
  "PICKED_UP",
  "IN_TRANSIT",
  "DELIVERED",
  "MISSING",
]);

// 1. Admin inventory update
export const updateInventorySchema = z
  .object({
    quantity: z.number().int().nonnegative(),
    reason: z.string().trim().min(1).max(500),
  })
  .strict();

// 2. Inventory query filters
export const inventoryQuerySchema = z
  .object({
    locationId: locationIdSchema.optional(),
    category: categorySchema.optional(),
    status: inventoryStatusSchema.optional(),
  })
  .strict();

// 3. Inventory location query
export const inventoryLocationQuerySchema = z
  .object({
    category: categorySchema.optional(),
  })
  .strict();

// 4. Inventory summary query
export const inventorySummaryQuerySchema = z
  .object({
    locationId: locationIdSchema.optional(),
  })
  .strict();

// 5. Stock allocation validation
export const stockAllocationSchema = z
  .object({
    category: categorySchema,
    locationId: locationIdSchema,
    quantity: z.number().int().positive().safe(),
  })
  .strict();

// 6. Stock reservation validation
export const reserveStockSchema = z
  .object({
    requestId: z.string().trim().min(1, "Request ID is required"),
    allocations: z
      .array(stockAllocationSchema)
      .min(1, "At least one stock allocation is required"),
  })
  .strict();

// Export inferred types
export type UpdateInventoryInput = z.infer<
  typeof updateInventorySchema
>;

export type InventoryQueryInput = z.infer<
  typeof inventoryQuerySchema
>;

export type InventoryLocationQueryInput = z.infer<
  typeof inventoryLocationQuerySchema
>;

export type InventorySummaryQueryInput = z.infer<
  typeof inventorySummaryQuerySchema
>;

export type StockAllocationInput = z.infer<
  typeof stockAllocationSchema
>;

export type ReserveStockInput = z.infer<
  typeof reserveStockSchema
>;
