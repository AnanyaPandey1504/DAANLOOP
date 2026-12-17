import type { APIGatewayProxyEvent } from 'aws-lambda';
import { z } from 'zod';
import { ValidationError } from './errors';

const uuidV4Schema = z.string().uuid('Idempotency-Key must be a valid UUID');

/**
 * Matches the IdempotencyKeys table schema in docs/database.md.
 * Persistence/transaction logic is deferred until shared team coordination.
 */
export interface IdempotencyRecord {
  idempotencyKey: string;
  operation: string;
  statusCode: number;
  responseBody: string;
  createdAt: string;
  expiresAt: number;
}

/**
 * Extracts and validates the required Idempotency-Key header (case-insensitive).
 */
export function requireIdempotencyKey(event: APIGatewayProxyEvent): string {
  const headers = event.headers ?? {};
  const rawKey =
    headers['Idempotency-Key'] ??
    headers['idempotency-key'] ??
    headers['IDEMPOTENCY-KEY'];

  if (!rawKey) {
    throw new ValidationError('Idempotency-Key header is required');
  }

  const result = uuidV4Schema.safeParse(rawKey.trim());
  if (!result.success) {
    throw new ValidationError('Idempotency-Key must be a valid UUIDv4');
  }

  return result.data;
}
