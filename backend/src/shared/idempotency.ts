import type { APIGatewayProxyEvent } from 'aws-lambda';
import { z } from 'zod';
import { ValidationError } from './errors';

const uuidV4Schema = z.string().uuid('Idempotency-Key must be a valid UUID');

/**
 * Matches the IdempotencyKeys table schema in infrastructure/table-schemas.json.
 */
export interface IdempotencyRecord {
  idempotencyKey: string;
  operation: string;
  statusCode: number;
  responseBody: string;
  createdAt: string;
  ttl: number;
}

function findIdempotencyHeader(event: APIGatewayProxyEvent): string | undefined {
  const headers = event.headers ?? {};
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === 'idempotency-key' && typeof value === 'string') {
      return value;
    }
  }
  return undefined;
}

/**
 * Extracts and validates an optional Idempotency-Key header (case-insensitive).
 */
export function optionalIdempotencyKey(event: APIGatewayProxyEvent): string | undefined {
  const rawKey = findIdempotencyHeader(event);
  if (rawKey === undefined || rawKey.trim().length === 0) {
    return undefined;
  }

  const result = uuidV4Schema.safeParse(rawKey.trim());
  if (!result.success) {
    throw new ValidationError('Idempotency-Key must be a valid UUIDv4');
  }

  return result.data;
}

/**
 * Extracts and validates the required Idempotency-Key header (case-insensitive).
 */
export function requireIdempotencyKey(event: APIGatewayProxyEvent): string {
  const key = optionalIdempotencyKey(event);
  if (!key) {
    throw new ValidationError('Idempotency-Key header is required');
  }
  return key;
}
