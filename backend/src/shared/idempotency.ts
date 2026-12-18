import { ConditionalCheckFailedException } from '@aws-sdk/client-dynamodb';
import { GetCommand, PutCommand } from '@aws-sdk/lib-dynamodb';
import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { z } from 'zod';
import { getDynamoDbClient } from './dynamodb';
import { requireEnv } from './env';
import { ConflictError, ValidationError } from './errors';
import { responseHeaders, successResponse } from './response';

const uuidV4Schema = z.string().uuid('Idempotency-Key must be a valid UUID');

const IDEMPOTENCY_TTL_SECONDS = 24 * 60 * 60;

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

export interface IdempotencyKeysRepository {
  getRecord(idempotencyKey: string): Promise<IdempotencyRecord | null>;
  saveRecord(record: IdempotencyRecord): Promise<void>;
}

export class DynamoDBIdempotencyKeysRepository
  implements IdempotencyKeysRepository
{
  async getRecord(idempotencyKey: string): Promise<IdempotencyRecord | null> {
    const tableName = requireEnv('IDEMPOTENCY_KEYS_TABLE');
    const client = getDynamoDbClient();

    const result = await client.send(
      new GetCommand({
        TableName: tableName,
        Key: { idempotencyKey },
        ConsistentRead: true,
      })
    );

    return (result.Item as IdempotencyRecord | undefined) ?? null;
  }

  async saveRecord(record: IdempotencyRecord): Promise<void> {
    const tableName = requireEnv('IDEMPOTENCY_KEYS_TABLE');
    const client = getDynamoDbClient();
    const nowSeconds = Math.floor(Date.now() / 1000);

    try {
      await client.send(
        new PutCommand({
          TableName: tableName,
          Item: record,
          ConditionExpression:
            'attribute_not_exists(idempotencyKey) OR #ttl < :now',
          ExpressionAttributeNames: {
            '#ttl': 'ttl',
          },
          ExpressionAttributeValues: {
            ':now': nowSeconds,
          },
        })
      );
    } catch (err) {
      if (err instanceof ConditionalCheckFailedException) {
        throw new ConflictError('Duplicate idempotent request in progress');
      }
      throw err;
    }
  }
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

/**
 * Executes a handler operation idempotently using IdempotencyKeysRepository.
 */
export async function executeIdempotent<T>(options: {
  event: APIGatewayProxyEvent;
  actorId: string;
  operation: string;
  repository: IdempotencyKeysRepository;
  execute: () => Promise<{ data: T; statusCode?: number; meta?: Record<string, unknown> }>;
}): Promise<APIGatewayProxyResult> {
  const rawKey = requireIdempotencyKey(options.event);
  const scopedKey = `${options.actorId}:${options.operation}:${rawKey}`;
  const nowSeconds = Math.floor(Date.now() / 1000);

  const existing = await options.repository.getRecord(scopedKey);
  if (existing && existing.ttl > nowSeconds) {
    return {
      statusCode: existing.statusCode,
      headers: responseHeaders(),
      body: existing.responseBody,
    };
  }

  const result = await options.execute();
  const response = successResponse(
    result.data,
    result.statusCode ?? 200,
    result.meta
  );

  await options.repository.saveRecord({
    idempotencyKey: scopedKey,
    operation: options.operation,
    statusCode: response.statusCode,
    responseBody: response.body,
    createdAt: new Date().toISOString(),
    ttl: nowSeconds + IDEMPOTENCY_TTL_SECONDS,
  });

  return response;
}
