import { ConditionalCheckFailedException } from '@aws-sdk/client-dynamodb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as dynamodbModule from '../shared/dynamodb';
import { ConflictError, ValidationError } from '../shared/errors';
import {
  DynamoDBIdempotencyKeysRepository,
  executeIdempotent,
  type IdempotencyKeysRepository,
} from '../shared/idempotency';
import { createApiGatewayEvent } from './helpers/api-gateway';

describe('Persistent Idempotency', () => {
  const sendMock = vi.fn();

  beforeEach(() => {
    process.env.IDEMPOTENCY_KEYS_TABLE = 'IdempotencyKeysTest';
    sendMock.mockReset();
    vi.spyOn(dynamodbModule, 'getDynamoDbClient').mockReturnValue({
      send: sendMock,
    } as never);
  });

  it('requires a valid UUIDv4 Idempotency-Key header', async () => {
    const repo = {
      getRecord: vi.fn(),
      saveRecord: vi.fn(),
    } as unknown as IdempotencyKeysRepository;

    await expect(
      executeIdempotent({
        event: createApiGatewayEvent(),
        actorId: 'admin-1',
        operation: 'POST:/v1/admin/requests/REQ-1/approve',
        repository: repo,
        execute: async () => ({ data: { ok: true } }),
      })
    ).rejects.toBeInstanceOf(ValidationError);

    await expect(
      executeIdempotent({
        event: createApiGatewayEvent({
          headers: { 'Idempotency-Key': 'not-a-uuid' },
        }),
        actorId: 'admin-1',
        operation: 'POST:/v1/admin/requests/REQ-1/approve',
        repository: repo,
        execute: async () => ({ data: { ok: true } }),
      })
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('executes once, saves 24h TTL record, and replays duplicate without re-executing', async () => {
    const key = '550e8400-e29b-41d4-a716-446655440000';
    const futureTtl = Math.floor(Date.now() / 1000) + 3600;
    const execute = vi
      .fn()
      .mockResolvedValue({ data: { requestId: 'REQ-1', status: 'APPROVED' } });

    const repo: IdempotencyKeysRepository = {
      getRecord: vi
        .fn()
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({
          idempotencyKey: `POST:/v1/admin/requests/REQ-1/approve:${key}`,
          operation: 'POST:/v1/admin/requests/REQ-1/approve',
          statusCode: 200,
          responseBody: JSON.stringify({
            data: { requestId: 'REQ-1', status: 'APPROVED' },
          }),
          createdAt: '2026-12-18T10:00:00.000Z',
          ttl: futureTtl,
        }),
      saveRecord: vi.fn().mockResolvedValue(undefined),
    };

    const event = createApiGatewayEvent({ headers: { 'Idempotency-Key': key } });

    const first = await executeIdempotent({
      event,
      actorId: 'admin-1',
      operation: 'POST:/v1/admin/requests/REQ-1/approve',
      repository: repo,
      execute,
    });
    expect(first.statusCode).toBe(200);
    expect(execute).toHaveBeenCalledTimes(1);
    expect(repo.saveRecord).toHaveBeenCalledTimes(1);

    const replay = await executeIdempotent({
      event,
      actorId: 'admin-1',
      operation: 'POST:/v1/admin/requests/REQ-1/approve',
      repository: repo,
      execute,
    });
    expect(replay.statusCode).toBe(200);
    expect(execute).toHaveBeenCalledTimes(1);

    // Different actor or different resource must not share cached response
    await executeIdempotent({
      event,
      actorId: 'admin-2',
      operation: 'POST:/v1/admin/requests/REQ-1/approve',
      repository: repo,
      execute,
    });
    expect(repo.getRecord).toHaveBeenLastCalledWith(
      `admin-2:POST:/v1/admin/requests/REQ-1/approve:${key}`
    );

    await executeIdempotent({
      event,
      actorId: 'admin-1',
      operation: 'POST:/v1/admin/requests/REQ-2/approve',
      repository: repo,
      execute,
    });
    expect(repo.getRecord).toHaveBeenLastCalledWith(
      `admin-1:POST:/v1/admin/requests/REQ-2/approve:${key}`
    );
  });

  it('re-executes when existing record is expired and maps concurrent Put conflict to 409', async () => {
    const key = '550e8400-e29b-41d4-a716-446655440001';
    const expiredTtl = Math.floor(Date.now() / 1000) - 60;
    const execute = vi.fn().mockResolvedValue({ data: { ok: true } });

    const expiredRepo: IdempotencyKeysRepository = {
      getRecord: vi.fn().mockResolvedValue({
        idempotencyKey: `op:${key}`,
        operation: 'op',
        statusCode: 200,
        responseBody: JSON.stringify({ data: { old: true } }),
        createdAt: '2026-12-17T10:00:00.000Z',
        ttl: expiredTtl,
      }),
      saveRecord: vi.fn().mockResolvedValue(undefined),
    };

    const res = await executeIdempotent({
      event: createApiGatewayEvent({ headers: { 'Idempotency-Key': key } }),
      actorId: 'admin-1',
      operation: 'op',
      repository: expiredRepo,
      execute,
    });
    expect(res.statusCode).toBe(200);
    expect(execute).toHaveBeenCalledTimes(1);

    const ddbRepo = new DynamoDBIdempotencyKeysRepository();
    sendMock.mockRejectedValueOnce(
      new ConditionalCheckFailedException({ message: 'exists', $metadata: {} })
    );
    await expect(
      ddbRepo.saveRecord({
        idempotencyKey: `op:${key}`,
        operation: 'op',
        statusCode: 200,
        responseBody: '{}',
        createdAt: '2026-12-18T10:00:00.000Z',
        ttl: Math.floor(Date.now() / 1000) + 3600,
      })
    ).rejects.toBeInstanceOf(ConflictError);
  });
});
