import type { APIGatewayProxyEvent } from 'aws-lambda';
import { ZodError, type ZodType } from 'zod';
import { ValidationError } from './errors';

/**
 * Parses and validates JSON request body against a Zod schema.
 */
export function parseJsonBody<T>(event: APIGatewayProxyEvent, schema: ZodType<T>): T {
  if (!event.body) {
    throw new ValidationError('Request body is required');
  }

  const rawBody = event.isBase64Encoded
    ? Buffer.from(event.body, 'base64').toString('utf8')
    : event.body;

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    throw new ValidationError('Invalid JSON in request body');
  }

  return validateWithSchema(schema, parsed, 'Invalid request body');
}

/**
 * Validates any input (query params, path params, etc.) against a Zod schema.
 */
export function validateWithSchema<T>(
  schema: ZodType<T>,
  input: unknown,
  message = 'Validation failed'
): T {
  try {
    return schema.parse(input);
  } catch (err) {
    if (err instanceof ZodError) {
      throw new ValidationError(message, err.flatten());
    }
    throw err;
  }
}
