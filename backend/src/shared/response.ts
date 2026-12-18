import type { APIGatewayProxyResult } from 'aws-lambda';
import { ZodError } from 'zod';
import { AppError, ValidationError } from './errors';

const DEFAULT_HEADERS: Record<string, string> = {
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type,Authorization,Idempotency-Key,X-Donation-Draft',
  'Access-Control-Allow-Methods': 'GET,POST,PATCH,PUT,DELETE,OPTIONS',
};

export interface SuccessEnvelope<T> {
  data: T;
  meta?: Record<string, unknown>;
}

export interface ErrorEnvelope {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

/**
 * Builds a standard API Gateway JSON success response matching docs/api.md.
 */
export function successResponse<T>(
  data: T,
  statusCode = 200,
  meta?: Record<string, unknown>
): APIGatewayProxyResult {
  const body: SuccessEnvelope<T> = meta ? { data, meta } : { data };
  return {
    statusCode,
    headers: DEFAULT_HEADERS,
    body: JSON.stringify(body),
  };
}

/**
 * Builds a standard API Gateway JSON error response matching docs/api.md.
 */
export function errorResponse(err: unknown): APIGatewayProxyResult {
  if (err instanceof ZodError) return errorResponse(new ValidationError(err.issues[0]?.message ?? 'Validation failed'));
  if (err instanceof AppError) {
    const body: ErrorEnvelope = {
      error: {
        code: err.code,
        message: err.message,
        ...(err.details !== undefined ? { details: err.details } : {}),
      },
    };
    return {
      statusCode: err.statusCode,
      headers: DEFAULT_HEADERS,
      body: JSON.stringify(body),
    };
  }

  console.error('Unhandled request error:', err instanceof Error ? err.name : 'Unknown error');
  const body: ErrorEnvelope = {
    error: {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred',
    },
  };
  return {
    statusCode: 500,
    headers: DEFAULT_HEADERS,
    body: JSON.stringify(body),
  };
}
