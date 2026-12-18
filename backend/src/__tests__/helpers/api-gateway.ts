import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { expect } from 'vitest';
import type { UserRole } from '../../shared/auth';

export interface MockEventOptions {
  body?: unknown;
  pathParameters?: Record<string, string>;
  queryStringParameters?: Record<string, string>;
  headers?: Record<string, string>;
  userId?: string;
  roles?: UserRole[];
}

/**
 * Builds a deterministic APIGatewayProxyEvent with optional Cognito claims.
 */
export function createApiGatewayEvent(
  options: MockEventOptions = {}
): APIGatewayProxyEvent {
  const claims =
    options.userId || options.roles
      ? {
          sub: options.userId ?? 'test-user-sub',
          'cognito:groups': options.roles ?? [],
        }
      : undefined;

  return {
    body: options.body !== undefined ? JSON.stringify(options.body) : null,
    headers: options.headers ?? {},
    multiValueHeaders: {},
    httpMethod: 'GET',
    isBase64Encoded: false,
    path: '/v1/test',
    pathParameters: options.pathParameters ?? null,
    queryStringParameters: options.queryStringParameters ?? null,
    multiValueQueryStringParameters: null,
    stageVariables: null,
    requestContext: {
      accountId: '123456789012',
      apiId: 'test-api',
      authorizer: claims ? { claims } : undefined,
      protocol: 'HTTP/1.1',
      httpMethod: 'GET',
      identity: {} as APIGatewayProxyEvent['requestContext']['identity'],
      path: '/v1/test',
      stage: 'test',
      requestId: 'test-request-id',
      requestTimeEpoch: 0,
      resourceId: 'test-resource',
      resourcePath: '/v1/test',
    },
    resource: '/v1/test',
  };
}

export function expectSuccessResponse<T>(
  result: APIGatewayProxyResult,
  expectedStatus = 200
): { data: T; meta?: Record<string, unknown> } {
  expect(result.statusCode).toBe(expectedStatus);
  return JSON.parse(result.body) as { data: T; meta?: Record<string, unknown> };
}

export function expectErrorResponse(
  result: APIGatewayProxyResult,
  expectedStatus: number,
  expectedCode?: string
): { error: { code: string; message: string; details?: unknown } } {
  expect(result.statusCode).toBe(expectedStatus);
  const parsed = JSON.parse(result.body) as {
    error: { code: string; message: string; details?: unknown };
  };
  if (expectedCode) {
    expect(parsed.error.code).toBe(expectedCode);
  }
  return parsed;
}
