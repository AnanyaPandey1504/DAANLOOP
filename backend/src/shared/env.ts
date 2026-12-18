import { z } from 'zod';

const envSchema = z.object({
  AWS_REGION: z.string().min(1).default('ap-south-1'),
  ALLOWED_ORIGIN: z.string().min(1).optional(),
  EVENT_BUS_NAME: z.string().min(1).optional(),
  S3_PHOTOS_BUCKET: z.string().min(1).optional(),
  TOKEN_PEPPER_SECRET_ARN: z.string().min(1).optional(),
});

export type EnvConfig = z.infer<typeof envSchema>;

/**
 * Parses environment variables on demand without failing at module import time.
 */
export function getEnv(): EnvConfig {
  return envSchema.parse(process.env);
}

/**
 * Retrieves a required environment variable at runtime when a handler actually needs it.
 */
export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value || value.trim().length === 0) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}
