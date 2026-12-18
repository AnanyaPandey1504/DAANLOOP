import { describe, expect, it } from 'vitest';
import { handler } from '../handlers/health';
import { createApiGatewayEvent, expectSuccessResponse } from './helpers/api-gateway';

describe('GET /v1/health', () => {
  it('returns 200 ok with service version', async () => {
    const event = createApiGatewayEvent();
    const result = await handler(event);
    const body = expectSuccessResponse<{ status: string; version: string }>(
      result,
      200
    );

    expect(body.data).toEqual({
      status: 'ok',
      version: '1.0.0',
    });
  });
});
