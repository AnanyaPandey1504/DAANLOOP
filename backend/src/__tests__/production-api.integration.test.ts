import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import {
  DynamoDBClient,
  CreateTableCommand,
  DeleteTableCommand,
  waitUntilTableExists,
} from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, PutCommand } from '@aws-sdk/lib-dynamodb';
import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';

// External AWS services are isolated; DynamoDB remains real (DynamoDB Local).
// The production handlers, repositories, services, transactions and response
// envelopes are all the actual application implementations.
vi.mock('../modules/donations/donation-storage', async () => {
  const actual = await vi.importActual<typeof import('../modules/donations/donation-storage')>(
    '../modules/donations/donation-storage',
  );
  return {
    ...actual,
    trackingHash: async (token: string) => `integration-token-${token}`,
    DonationPhotos: class {
      async presignUpload() { return 'https://s3.integration.invalid/upload'; }
      async sanitizeUpload() { return; }
      async remove() { return; }
      async presignRead() { return 'https://s3.integration.invalid/read'; }
    },
  };
});

vi.mock('../modules/admin/directory/cognito-directory', () => ({
  CognitoDirectory: class {
    async find(_role: string, userId: string) { return { userId, active: true }; }
    async create(role: string, input: { email: string; name: string }) { return { id: randomUUID(), role, email: input.email, name: input.name, active: true }; }
    async createPending(input: { email: string; name: string }) { return { id: randomUUID(), username: input.email }; }
    async activatePending(role: string, username: string, expectedSub?: string) { return { id: expectedSub ?? randomUUID(), username, role, active: true }; }
    async deletePending() { return; }
    async all() { return []; }
  },
}));

import {
  createDonation,
  photoUpload,
  submitDonation,
  trackDonation,
} from '../handlers/donations';
import {
  pendingDonations,
  donationDetails,
  photoRead,
  createBatch,
  assignBatch,
  collectBatch,
  verifyBatch,
} from '../handlers/volunteers';
import { list as listInventory } from '../handlers/inventory';
import { inventory as ngoInventory } from '../handlers/ngos';
import { handler as createNgoRequest } from '../handlers/ngo-requests/create-ngo-request';
import { handler as approveNgoRequest } from '../handlers/admin-requests/approve-ngo-request';
import { handler as createDelivery } from '../handlers/deliveries/create-delivery';
import { handler as assignDelivery } from '../handlers/deliveries/assign-delivery';
import { handler as pickupDelivery } from '../handlers/deliveries/pickup-delivery';
import { handler as dispatchDelivery } from '../handlers/deliveries/dispatch-delivery';
import { submit as submitRegistration, list as listRegistrations, approve as approveRegistration, reject as rejectRegistration } from '../handlers/registration';
import { handler as confirmDelivery } from '../handlers/deliveries/confirm-delivery';

const endpoint = process.env.DYNAMODB_ENDPOINT;
const enabled = Boolean(endpoint);
const createdTables: string[] = [];
let client: DynamoDBClient;
let document: DynamoDBDocumentClient;

function apiEvent(options: {
  method: string;
  path: string;
  userId?: string;
  roles?: string[];
  body?: unknown;
  pathParameters?: Record<string, string>;
  headers?: Record<string, string>;
  queryStringParameters?: Record<string, string>;
}): APIGatewayProxyEvent {
  const claims = options.userId
    ? { sub: options.userId, 'cognito:groups': options.roles ?? [] }
    : undefined;
  return {
    body: options.body === undefined ? null : JSON.stringify(options.body),
    headers: options.headers ?? {},
    multiValueHeaders: {},
    httpMethod: options.method,
    isBase64Encoded: false,
    path: options.path,
    pathParameters: options.pathParameters ?? null,
    queryStringParameters: options.queryStringParameters ?? null,
    multiValueQueryStringParameters: null,
    stageVariables: null,
    requestContext: {
      accountId: '123456789012', apiId: 'integration-api',
      authorizer: claims ? { claims } : undefined,
      protocol: 'HTTP/1.1', httpMethod: options.method,
      identity: {} as APIGatewayProxyEvent['requestContext']['identity'],
      path: options.path, stage: 'test', requestId: randomUUID(),
      requestTimeEpoch: Date.now(), resourceId: 'integration-resource',
      resourcePath: options.path,
    },
    resource: options.path,
  } as APIGatewayProxyEvent;
}

async function call<T>(
  handler: (event: APIGatewayProxyEvent) => Promise<APIGatewayProxyResult>,
  options: Parameters<typeof apiEvent>[0],
  expectedStatus = 200,
): Promise<T> {
  const response = await handler(apiEvent(options));
  expect(response.statusCode, `${options.method} ${options.path}: ${response.body}`).toBe(expectedStatus);
  const parsed = JSON.parse(response.body);
  if (expectedStatus >= 400) return parsed as T;
  return parsed.data as T;
}

describe.skipIf(!enabled)('Production API handlers → DynamoDB Local', () => {
  beforeAll(async () => {
    if (!endpoint || !['127.0.0.1', 'localhost', '[::1]'].includes(new URL(endpoint).hostname)) {
      throw new Error('DYNAMODB_ENDPOINT must point to localhost DynamoDB Local.');
    }
    process.env.AWS_REGION = 'ap-south-1';
    delete process.env.EVENT_BUS_NAME;
    client = new DynamoDBClient({
      endpoint,
      region: 'ap-south-1',
      credentials: { accessKeyId: 'local', secretAccessKey: 'local' },
    });
    document = DynamoDBDocumentClient.from(client, {
      marshallOptions: { removeUndefinedValues: true },
    });

    const manifest = JSON.parse(await readFile(
      resolve(__dirname, '../../../infrastructure/table-schemas.json'), 'utf8',
    )) as { tables: Array<{
      name: string; environment: string; partitionKey: string; sortKey?: string;
      indexes: Array<{ name: string; partitionKey: string; sortKey?: string }>;
    }> };
    const prefix = `api-it-${randomUUID().slice(0, 8)}`;
    for (const table of manifest.tables) {
      const tableName = `${prefix}-${table.name}`;
      process.env[table.environment] = tableName;
      const keySchema = (pk: string, sk?: string) => [
        { AttributeName: pk, KeyType: 'HASH' as const },
        ...(sk ? [{ AttributeName: sk, KeyType: 'RANGE' as const }] : []),
      ];
      const attributes = new Set([
        table.partitionKey, table.sortKey,
        ...table.indexes.flatMap((index) => [index.partitionKey, index.sortKey]),
      ].filter((value): value is string => Boolean(value)));
      await client.send(new CreateTableCommand({
        TableName: tableName,
        BillingMode: 'PAY_PER_REQUEST',
        KeySchema: keySchema(table.partitionKey, table.sortKey),
        AttributeDefinitions: [...attributes].map((AttributeName) => ({ AttributeName, AttributeType: 'S' as const })),
        ...(table.indexes.length ? {
          GlobalSecondaryIndexes: table.indexes.map((index) => ({
            IndexName: index.name,
            KeySchema: keySchema(index.partitionKey, index.sortKey),
            Projection: { ProjectionType: 'ALL' as const },
          })),
        } : {}),
      }));
      createdTables.push(tableName);
      await waitUntilTableExists(
        { client, maxWaitTime: 30, minDelay: 1, maxDelay: 3 },
        { TableName: tableName },
      );
    }
  }, 60_000);

  afterAll(async () => {
    for (const TableName of createdTables) {
      await client.send(new DeleteTableCommand({ TableName })).catch(() => undefined);
    }
    client?.destroy();
  }, 60_000);

  it('accepts applications with applicant passwords and restricts account activation to an admin review', async () => {
    const body = {
      role: 'VOLUNTEER',
      name: 'Registration Test',
      email: 'apply@example.test',
      phone: '+91 98765 43210',
      affiliation: 'Campus CSE',
      campusId: '2428CSE1292',
      preferredLocation: 'LOC-01',
      availability: 'Evenings',
      password: 'RegistrationTest#123',
    };
    const application = { method: 'POST', path: '/v1/registration-requests', body };
    await call(submitRegistration, application, 202);
    await call(submitRegistration, { ...application, body: { ...body, email: body.email.toUpperCase() } }, 202);
    await call(submitRegistration, { ...application, body: { ...body, role: 'ADMIN' } }, 400);
    await call(submitRegistration, { ...application, body: { ...body, password: 'weak' } }, 400);
    await call(submitRegistration, {
      ...application,
      body: { ...body, email: 'ngo@example.test', role: 'NGO', affiliation: 'Warmth NGO', registrationNumber: 'NGO-80G-99', address: 'Ghaziabad' },
    }, 202);
    const listing = { method: 'GET', path: '/v1/admin/registration-requests' };
    await call(listRegistrations, listing, 401);
    await call(listRegistrations, { ...listing, userId: 'volunteer', roles: ['VOLUNTEER'] }, 403);
    const admin = { userId: 'admin-registration', roles: ['ADMIN'] };
    const requests = await call<{ requestId: string; role: string; status: string; passwordConfigured?: boolean; phone: string }[]>(listRegistrations, { ...listing, ...admin });
    expect(requests).toHaveLength(2);
    const volunteer = requests.find((row) => row.role === 'VOLUNTEER')!;
    const ngo = requests.find((row) => row.role === 'NGO')!;
    expect(volunteer.passwordConfigured).toBe(true);
    expect(volunteer.phone).toBe('+91 98765 43210');
    const approval = { method: 'POST', path: `/v1/admin/registration-requests/${volunteer.requestId}/approve`, pathParameters: { id: volunteer.requestId } };
    await call(approveRegistration, { ...approval, userId: 'ngo', roles: ['NGO'] }, 403);
    const approved = await call<{ status: string; accountId: string }>(approveRegistration, { ...approval, ...admin });
    expect(approved.status).toBe('APPROVED');
    expect((await call<{ accountId: string }>(approveRegistration, { ...approval, ...admin })).accountId).toBe(approved.accountId);
    const rejected = await call<{ status: string }>(rejectRegistration, { method: 'POST', path: `/v1/admin/registration-requests/${ngo.requestId}/reject`, pathParameters: { id: ngo.requestId }, ...admin });
    expect(rejected.status).toBe('REJECTED');
    const record = await document.send(new GetCommand({ TableName: process.env.REGISTRATION_REQUESTS_TABLE!, Key: { requestId: volunteer.requestId }, ConsistentRead: true }));
    expect(record.Item?.accountId).toBe(approved.accountId);
    expect(record.Item).not.toHaveProperty('password');
  });

  it('executes donor → volunteer → inventory → NGO → admin → delivery → receipt through production handlers', async () => {
    const location = {
      locationId: 'LOC-IT-01', locationName: 'Integration Test Drop Point',
      qrReference: 'qr_integration_test_01', active: true,
    };
    await document.send(new PutCommand({ TableName: process.env.LOCATIONS_TABLE!, Item: location }));

    // 1. Donor creates a draft, requests photo upload, submits, and tracks it.
    const draft = await call<{ donationId: string; draftSecret: string }>(createDonation, {
      method: 'POST', path: '/v1/donations',
      body: { qrReference: location.qrReference, declaredItems: [{ category: 'blankets', quantity: 5 }] },
    }, 201);
    await call(photoUpload, {
      method: 'POST', path: `/v1/donations/${draft.donationId}/photo-upload`,
      pathParameters: { id: draft.donationId },
      headers: { 'X-Donation-Draft': draft.draftSecret },
      body: { contentType: 'image/jpeg', contentLength: 512 },
    });
    const receipt = await call<{ donationId: string; status: string; trackingToken: string }>(submitDonation, {
      method: 'POST', path: `/v1/donations/${draft.donationId}/submit`,
      pathParameters: { id: draft.donationId },
      headers: { 'X-Donation-Draft': draft.draftSecret, 'Idempotency-Key': randomUUID() },
    });
    expect(receipt.status).toBe('PENDING_COLLECTION');
    const tracked = await call<{ donationId: string; status: string }>(trackDonation, {
      method: 'POST', path: '/v1/donations/track',
      body: { donationId: draft.donationId, trackingToken: receipt.trackingToken },
    });
    expect(tracked.status).toBe('PENDING_COLLECTION');

    // 2. Volunteer sees the donation, creates a batch, self-assigns and collects it.
    const volunteer = { userId: 'volunteer-it-01', roles: ['VOLUNTEER'] };
    const pending = await call<Array<{ donationId: string }>>(pendingDonations, {
      method: 'GET', path: '/v1/volunteers/pending-donations', ...volunteer,
    });
    expect(pending.some((row) => row.donationId === draft.donationId)).toBe(true);

    // A volunteer must not receive a photo URL before the donation is assigned to them.
    const beforeAssignment = await photoRead(apiEvent({
      method: 'GET', path: `/v1/volunteers/donations/${draft.donationId}/photo`,
      pathParameters: { id: draft.donationId }, ...volunteer,
    }));
    expect(beforeAssignment.statusCode).toBe(404);
    const detailsBeforeAssignment = await donationDetails(apiEvent({
      method: 'GET', path: `/v1/volunteers/donations/${draft.donationId}`,
      pathParameters: { id: draft.donationId }, ...volunteer,
    }));
    expect(detailsBeforeAssignment.statusCode).toBe(404);

    const batch = await call<{ batchId: string }>(createBatch, {
      method: 'POST', path: '/v1/collection-batches', ...volunteer,
      body: { locationId: location.locationId, donationIds: [draft.donationId] },
    }, 201);
    await call(assignBatch, {
      method: 'POST', path: `/v1/collection-batches/${batch.batchId}/assign`,
      pathParameters: { id: batch.batchId }, ...volunteer, body: {},
    });
    const photo = await call<{ photoUrl: string }>(photoRead, {
      method: 'GET', path: `/v1/volunteers/donations/${draft.donationId}/photo`,
      pathParameters: { id: draft.donationId }, ...volunteer,
    });
    expect(photo.photoUrl).toContain('s3.integration.invalid');
    const detailsAfterAssignment = await call<{ donationId: string }>(donationDetails, {
      method: 'GET', path: `/v1/volunteers/donations/${draft.donationId}`,
      pathParameters: { id: draft.donationId }, ...volunteer,
    });
    expect(detailsAfterAssignment.donationId).toBe(draft.donationId);
    await call(collectBatch, {
      method: 'POST', path: `/v1/collection-batches/${batch.batchId}/collect`,
      pathParameters: { id: batch.batchId }, ...volunteer,
    });
    await call(verifyBatch, {
      method: 'POST', path: `/v1/collection-batches/${batch.batchId}/verify`,
      pathParameters: { id: batch.batchId }, ...volunteer,
      headers: { 'Idempotency-Key': randomUUID() },
      body: { donations: [{ donationId: draft.donationId, items: [{ category: 'blankets', quantity: 4, rejected: 1, reason: 'Damaged' }] }] },
    });

    // 3. Verify the Admin/Volunteer inventory view and NGO aggregate view.
    const inventory = await call<Array<{ category: string; available?: number; quantity?: number }>>(listInventory, {
      method: 'GET', path: '/v1/inventory', userId: 'admin-it-01', roles: ['ADMIN'],
    });
    expect(inventory.length).toBeGreaterThan(0);
    const ngoStock = await call<Array<{ category: string; available: number }>>(ngoInventory, {
      method: 'GET', path: '/v1/ngos/inventory', userId: 'ngo-it-01', roles: ['NGO'],
    });
    expect(ngoStock.find((row) => row.category === 'blankets')?.available).toBe(4);

    // 4. NGO request; Admin approves and reserves exactly three blankets.
    const request = await call<{ requestId: string; status: string }>(createNgoRequest, {
      method: 'POST', path: '/v1/ngos/requests', userId: 'ngo-it-01', roles: ['NGO'],
      headers: { 'Idempotency-Key': randomUUID() },
      body: { requestedItems: [{ category: 'blankets', quantity: 3 }] },
    }, 201);
    expect(request.status).toBe('PENDING');
    const approved = await call<{ status: string }>(approveNgoRequest, {
      method: 'POST', path: `/v1/admin/requests/${request.requestId}/approve`,
      pathParameters: { id: request.requestId }, userId: 'admin-it-01', roles: ['ADMIN'],
      headers: { 'Idempotency-Key': randomUUID() },
      body: {
        approvedItems: [{ category: 'blankets', quantity: 3 }],
        allocations: [{ category: 'blankets', locationId: location.locationId, quantity: 3 }],
      },
    });
    expect(approved.status).toBe('APPROVED');

    // 5. Admin creates/assigns delivery; volunteer picks up and dispatches;
    // NGO confirms two of three, producing one missing item.
    const delivery = await call<{ deliveryId: string }>(createDelivery, {
      method: 'POST', path: '/v1/admin/deliveries', userId: 'admin-it-01', roles: ['ADMIN'],
      body: { requestId: request.requestId },
    }, 201);
    await call(assignDelivery, {
      method: 'POST', path: `/v1/admin/deliveries/${delivery.deliveryId}/assign`,
      pathParameters: { id: delivery.deliveryId }, userId: 'admin-it-01', roles: ['ADMIN'],
      body: { volunteerId: volunteer.userId },
    });
    await call(pickupDelivery, {
      method: 'POST', path: `/v1/volunteers/deliveries/${delivery.deliveryId}/pickup`,
      pathParameters: { id: delivery.deliveryId }, ...volunteer,
    });
    await call(dispatchDelivery, {
      method: 'POST', path: `/v1/volunteers/deliveries/${delivery.deliveryId}/dispatch`,
      pathParameters: { id: delivery.deliveryId }, ...volunteer,
    });
    const confirmed = await call<{ status: string }>(confirmDelivery, {
      method: 'POST', path: `/v1/ngos/deliveries/${delivery.deliveryId}/confirm`,
      pathParameters: { id: delivery.deliveryId }, userId: 'ngo-it-01', roles: ['NGO'],
      headers: { 'Idempotency-Key': randomUUID() },
      body: { quantities: [2], discrepancy: 'One missing' },
    });
    expect(confirmed.status).toBe('DISCREPANCY');

    // 6. Assert persisted DynamoDB state after all handler calls.
    const expected = [
      ['AVAILABLE', 1], ['RESERVED', 0], ['PICKED_UP', 0],
      ['IN_TRANSIT', 0], ['DELIVERED', 2], ['MISSING', 1],
    ] as const;
    for (const [status, quantity] of expected) {
      const row = await document.send(new GetCommand({
        TableName: process.env.INVENTORY_TABLE_NAME!,
        Key: { PK: location.locationId, SK: `blankets#${status}` },
        ConsistentRead: true,
      }));
      expect(row.Item?.quantity ?? 0, `final ${status} quantity`).toBe(quantity);
    }
  }, 120_000);
});
