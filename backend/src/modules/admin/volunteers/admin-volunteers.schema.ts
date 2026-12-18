import { z } from 'zod';

export const listAdminVolunteersQuerySchema = z.object({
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

export const adminVolunteerIdParamSchema = z.object({
  id: z.string().trim().min(1, 'Volunteer ID is required'),
});

export type ListAdminVolunteersQuery = z.infer<
  typeof listAdminVolunteersQuerySchema
>;
