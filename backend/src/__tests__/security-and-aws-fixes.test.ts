import { randomUUID } from 'node:crypto';
import { TransactionCanceledException } from '@aws-sdk/client-dynamodb';
import { TransactWriteCommand } from '@aws-sdk/lib-dynamodb';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getAuthContext } from '../shared/auth';
import * as dynamodbModule from '../shared/dynamodb';
import { ConflictError, UnauthorizedError, ValidationError } from '../shared/errors';
import { optionalIdempotencyKey, requireIdempotencyKey } from '../shared/idempotency';
import { successResponse } from '../shared/response';
import { commitMutation, readOperation } from '../shared/transactions';
import { parseJsonBody } from '../shared/validation';
import { buildAuditLogItem } from '../shared/audit';
import { CognitoDirectory } from '../modules/admin/directory/cognito-directory';
import { DeliveriesService } from '../modules/deliveries/deliveries.service';
import type { DeliveriesRepository } from '../modules/deliveries/deliveries.repository';
import type { NgoRequestsRepository } from '../modules/ngo-requests/ngo-requests.repository';
import { transitionDelivery } from '../modules/deliveries/atomic-delivery';
import { DonationService } from '../modules/donations/donation.service';
import { sanitizeDonationPhoto } from '../modules/donations/photo';
import { createNgoRequestSchema } from '../modules/ngo-requests/ngo-requests.schema';
import { NotificationEventsService } from '../modules/notifications/notification-events.service';
import { NotificationsRepository } from '../modules/notifications/notifications.repository';
import { adjustInventory, audits as listAudits } from '../handlers/admin/operations';
import { createApiGatewayEvent, expectErrorResponse, expectSuccessResponse } from './helpers/api-gateway';
import { z } from 'zod';

describe('Security & AWS Production Fixes', () => {
  const originalOrigin = process.env.ALLOWED_ORIGIN;

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalOrigin === undefined) delete process.env.ALLOWED_ORIGIN;
    else process.env.ALLOWED_ORIGIN = originalOrigin;
  });

  describe('Auth, Validation, CORS & Idempotency', () => {
    it('parses REST v1 and HTTP API v2 JWT authorizer claims including bracket groups', () => {
      const v2Event = createApiGatewayEvent();
      v2Event.requestContext.authorizer = {
        jwt: {
          claims: {
            sub: 'admin-42',
            email: 'admin@campus.edu',
            token_use: 'id',
            'cognito:groups': '[ADMIN VOLUNTEER]',
          },
        },
      };
      expect(getAuthContext(v2Event)).toEqual({
        userId: 'admin-42',
        roles: ['ADMIN', 'VOLUNTEER'],
        email: 'admin@campus.edu',
      });

      const badTokenUse = createApiGatewayEvent();
      badTokenUse.requestContext.authorizer = {
        claims: { sub: 'u1', token_use: 'refresh', 'cognito:groups': ['ADMIN'] },
      };
      expect(() => getAuthContext(badTokenUse)).toThrow(UnauthorizedError);
    });

    it('decodes base64-encoded API Gateway JSON bodies', () => {
      const event = createApiGatewayEvent();
      event.body = Buffer.from(JSON.stringify({ count: 7 }), 'utf8').toString('base64');
      event.isBase64Encoded = true;
      expect(parseJsonBody(event, z.object({ count: z.number() }))).toEqual({ count: 7 });
    });

    it('extracts Idempotency-Key case-insensitively and handles optional keys', () => {
      const key = randomUUID();
      const event = createApiGatewayEvent({ headers: { 'Idempotency-key': key } });
      expect(requireIdempotencyKey(event)).toBe(key);
      expect(optionalIdempotencyKey(createApiGatewayEvent())).toBeUndefined();
      expect(() =>
        optionalIdempotencyKey(createApiGatewayEvent({ headers: { 'idempotency-key': 'not-a-uuid' } }))
      ).toThrow(ValidationError);
    });

    it('sets security headers and never emits wildcard CORS when ALLOWED_ORIGIN is unset', () => {
      delete process.env.ALLOWED_ORIGIN;
      const resNoOrigin = successResponse({ ok: true });
      expect(resNoOrigin.headers?.['Access-Control-Allow-Origin']).toBeUndefined();
      expect(resNoOrigin.headers?.['X-Content-Type-Options']).toBe('nosniff');
      expect(resNoOrigin.headers?.['X-Frame-Options']).toBe('DENY');
      expect(resNoOrigin.headers?.['Strict-Transport-Security']).toContain('max-age=');

      process.env.ALLOWED_ORIGIN = 'https://blanketrun.example.com';
      const resWithOrigin = successResponse({ ok: true });
      expect(resWithOrigin.headers?.['Access-Control-Allow-Origin']).toBe('https://blanketrun.example.com');
      expect(resWithOrigin.headers?.Vary).toBe('Origin');
    });

    it('ignores expired idempotency records and rethrows non-conditional transaction errors', async () => {
      process.env.IDEMPOTENCY_KEYS_TABLE = 'IdempotencyTest';
      process.env.AUDIT_LOGS_TABLE = 'AuditTest';
      delete process.env.EVENT_BUS_NAME;

      const sendMock = vi.fn();
      vi.spyOn(dynamodbModule, 'getDynamoDbClient').mockReturnValue({ send: sendMock } as never);

      // Expired TTL record should be ignored instead of replayed or conflicting
      sendMock.mockResolvedValueOnce({
        Item: {
          idempotencyKey: 'k',
          fingerprint: 'other-fingerprint',
          responseBody: JSON.stringify({ stale: true }),
          ttl: Math.floor(Date.now() / 1000) - 60,
        },
      });
      const expired = await readOperation({ actorId: 'a', operation: 'OP', key: randomUUID(), input: { x: 1 } });
      expect(expired).toBeUndefined();

      // Throttling TransactionCanceledException must NOT be masked as 409 ConflictError
      const throttled = new TransactionCanceledException({
        message: 'Throttled',
        $metadata: {},
        CancellationReasons: [{ Code: 'ProvisionedThroughputExceeded' }],
      });
      sendMock.mockRejectedValueOnce(throttled);
      const audit = buildAuditLogItem({
        entityType: 'INVENTORY',
        entityId: 'LOC-01:blankets',
        action: 'STOCK_ADJUSTED',
        actorId: 'admin-1',
        actorRole: 'ADMIN',
      });
      await expect(commitMutation([], audit, { ok: true })).rejects.toBe(throttled);
    });
  });

  describe('Notifications Partitioning, TTL & Volunteer Confirmation', () => {
    beforeEach(() => {
      process.env.NOTIFICATIONS_TABLE = 'NotificationsTest';
    });

    it('isolates DEDUP locks into a separate partition with TTL and rethrows throttling errors', async () => {
      const sendMock = vi.fn().mockResolvedValueOnce({});
      vi.spyOn(dynamodbModule, 'getDynamoDbClient').mockReturnValue({ send: sendMock } as never);

      const repo = new NotificationsRepository();
      const record = {
        recipientUserId: 'user-1',
        sk: '2026-12-18T10:00:00.000Z#NTF-1',
        notificationId: 'NTF-1',
        recipientRole: 'NGO' as const,
        eventType: 'NGO_REQUEST_APPROVED' as const,
        title: 'Approved',
        message: 'Approved',
        relatedEntityType: 'NGO_REQUEST' as const,
        relatedEntityId: 'REQ-1',
        deduplicationKey: 'evt-1#user-1',
        isRead: false,
        createdAt: '2026-12-18T10:00:00.000Z',
      };

      expect(await repo.createNotificationIdempotent(record, 'evt-1')).toBe(true);
      const txCmd = sendMock.mock.calls[0][0] as TransactWriteCommand;
      const items = txCmd.input.TransactItems ?? [];
      expect(items[0]?.Put?.Item?.recipientUserId).toBe('DEDUP#user-1');
      expect(items[0]?.Put?.Item?.sk).toBe('evt-1');
      expect(typeof items[0]?.Put?.Item?.ttl).toBe('number');
      expect(items[1]?.Put?.Item?.recipientUserId).toBe('user-1');
      expect(typeof items[1]?.Put?.Item?.ttl).toBe('number');

      const throttled = new TransactionCanceledException({
        message: 'Throttled',
        $metadata: {},
        CancellationReasons: [{ Code: 'TransactionConflict' }],
      });
      sendMock.mockRejectedValueOnce(throttled);
      await expect(repo.createNotificationIdempotent(record, 'evt-2')).rejects.toBe(throttled);
    });

    it('notifies both admins and the assigned volunteer on DELIVERY_CONFIRMED', async () => {
      const notifRepo = {
        createNotificationIdempotent: vi.fn().mockResolvedValue(true),
      } as unknown as NotificationsRepository;
      const deliveriesRepo = {
        getDeliveryById: vi.fn().mockResolvedValue({
          deliveryId: 'DEL-1',
          assignedVolunteerId: 'vol-1',
          ngoId: 'ngo-1',
        }),
      } as unknown as DeliveriesRepository;

      const service = new NotificationEventsService(
        notifRepo,
        {} as NgoRequestsRepository,
        deliveriesRepo,
        { getAdminUserIds: vi.fn().mockResolvedValue(['admin-1']) }
      );

      const res = await service.processEventBridgeEvent('evt-confirm-1', 'DELIVERY_CONFIRMED', {
        entityId: 'DEL-1',
      });
      expect(res).toEqual({ processed: true, createdCount: 2 });
      const recipients = (notifRepo.createNotificationIdempotent as ReturnType<typeof vi.fn>).mock.calls.map(
        (call) => call[0].recipientUserId
      );
      expect(recipients).toEqual(['admin-1', 'vol-1']);
    });
  });

  describe('Donation Photo Magic Bytes, EXIF Scrubbing & Public Locations', () => {
    it('rejects spoofed magic bytes and strips EXIF metadata from valid JPEGs', async () => {
      const fakeJpeg = Buffer.from('not-a-jpeg-payload-at-all');
      await expect(sanitizeDonationPhoto(fakeJpeg, 'image/jpeg')).rejects.toBeInstanceOf(ValidationError);

      const withExif = await sharp({ create: { width: 16, height: 16, channels: 3, background: 'blue' } })
        .withExif({ IFD0: { ImageDescription: 'secret-gps-note' } })
        .jpeg()
        .toBuffer();
      expect(withExif.includes(Buffer.from('secret-gps-note'))).toBe(true);

      const sanitized = await sanitizeDonationPhoto(withExif, 'image/jpeg');
      expect(sanitized[0]).toBe(0xff);
      expect(sanitized[1]).toBe(0xd8);
      expect(sanitized.includes(Buffer.from('secret-gps-note'))).toBe(false);
    });

    it('omits qrReference from public GET /v1/locations', async () => {
      const mockRepo = {
        listLocations: vi.fn().mockResolvedValue([
          { locationId: 'LOC-01', locationName: "Girls' Hostel", qrReference: 'qr_secret_1', active: true },
          { locationId: 'LOC-02', locationName: "Boys' Hostel", qrReference: 'qr_secret_2', active: false },
        ]),
      };
      const service = new DonationService(mockRepo as never, {} as never);
      const result = await service.listLocations();
      expect(result).toEqual([{ locationId: 'LOC-01', locationName: "Girls' Hostel", active: true }]);
      expect('qrReference' in result[0]).toBe(false);
    });
  });

  describe('Cognito Directory Account Provisioning', () => {
    it('sets email_verified, sets permanent password, and maps Cognito errors cleanly', async () => {
      process.env.COGNITO_USER_POOL_ID = 'ap-south-1_TestPool';
      const directory = new CognitoDirectory();
      const sendMock = vi.fn();
      (directory as unknown as { client: { send: typeof sendMock } }).client = { send: sendMock };

      sendMock
        .mockResolvedValueOnce({
          User: {
            Username: 'vol@example.com',
            Enabled: true,
            UserStatus: 'FORCE_CHANGE_PASSWORD',
            Attributes: [
              { Name: 'sub', Value: 'sub-vol-1' },
              { Name: 'email', Value: 'vol@example.com' },
              { Name: 'name', Value: 'Vol One' },
            ],
          },
        })
        .mockResolvedValueOnce({})
        .mockResolvedValueOnce({});

      const account = await directory.create('VOLUNTEER', {
        name: 'Vol One',
        email: 'VOL@Example.com',
        password: 'Strong#Password1',
      });
      expect(account.id).toBe('sub-vol-1');
      expect(account.accountStatus).toBe('CONFIRMED');
      expect(sendMock).toHaveBeenCalledTimes(3);

      const createInput = sendMock.mock.calls[0][0].input;
      expect(createInput.UserAttributes).toContainEqual({ Name: 'email_verified', Value: 'true' });

      const dupError = Object.assign(new Error('Exists'), { name: 'UsernameExistsException' });
      sendMock.mockRejectedValueOnce(dupError);
      await expect(
        directory.create('NGO', { name: 'Dup', email: 'dup@example.com', password: 'Strong#Password1' })
      ).rejects.toBeInstanceOf(ConflictError);

      const weakPwd = Object.assign(new Error('Weak'), { name: 'InvalidPasswordException' });
      sendMock.mockRejectedValueOnce(weakPwd);
      await expect(
        directory.create('NGO', { name: 'Weak', email: 'weak@example.com', password: 'weakpassword' })
      ).rejects.toBeInstanceOf(ValidationError);
    });

    it('stages pending accounts disabled before password setup, activates on approval, and guards pending deletion', async () => {
      process.env.COGNITO_USER_POOL_ID = 'ap-south-1_TestPool';
      const directory = new CognitoDirectory();
      const sendMock = vi.fn();
      (directory as unknown as { client: { send: typeof sendMock } }).client = { send: sendMock };

      sendMock
        .mockResolvedValueOnce({
          User: {
            Username: 'pending@example.com',
            Attributes: [{ Name: 'sub', Value: 'sub-pending-1' }],
          },
        })
        .mockResolvedValueOnce({})
        .mockResolvedValueOnce({});

      const staged = await directory.createPending({
        name: 'Pending Vol',
        email: 'Pending@Example.com',
        password: 'Strong#Password1',
      });
      expect(staged).toEqual({ id: 'sub-pending-1', username: 'pending@example.com' });
      // Must disable BEFORE setting the permanent password and must NOT assign any group yet.
      expect(sendMock.mock.calls.map((c) => c[0].constructor.name)).toEqual([
        'AdminCreateUserCommand',
        'AdminDisableUserCommand',
        'AdminSetUserPasswordCommand',
      ]);

      // Refuses to delete a user that already belongs to a role group.
      sendMock.mockReset();
      sendMock.mockResolvedValueOnce({ Groups: [{ GroupName: 'VOLUNTEER' }] });
      await directory.deletePending('pending@example.com');
      expect(sendMock).toHaveBeenCalledTimes(1);

      // Deletes an ungrouped pending user cleanly.
      sendMock.mockReset();
      sendMock.mockResolvedValueOnce({ Groups: [] }).mockResolvedValueOnce({});
      await directory.deletePending('pending@example.com');
      expect(sendMock.mock.calls.map((c) => c[0].constructor.name)).toEqual([
        'AdminListGroupsForUserCommand',
        'AdminDeleteUserCommand',
      ]);

      // Activates pending user by adding role group then enabling.
      sendMock.mockReset();
      sendMock.mockResolvedValueOnce({}).mockResolvedValueOnce({});
      const active = await directory.activatePending('NGO', 'pending@example.com', 'sub-pending-1');
      expect(active.active).toBe(true);
      expect(sendMock.mock.calls.map((c) => c[0].constructor.name)).toEqual([
        'AdminAddUserToGroupCommand',
        'AdminEnableUserCommand',
      ]);
    });
  });

  describe('NGO Request Validation, Deliveries Discrepancy & Admin Ops', () => {
    it('blocks case/alias duplicate categories and excessive quantities in NGO requests', () => {
      expect(
        createNgoRequestSchema.safeParse({
          requestedItems: [
            { category: 'blankets', quantity: 5 },
            { category: 'BLANKETS', quantity: 5 },
          ],
        }).success
      ).toBe(false);

      expect(
        createNgoRequestSchema.safeParse({
          requestedItems: [
            { category: 'jackets', quantity: 2 },
            { category: 'WINTER_JACKETS', quantity: 3 },
          ],
        }).success
      ).toBe(false);

      expect(
        createNgoRequestSchema.safeParse({
          requestedItems: [{ category: 'BLANKETS', quantity: 10_001 }],
        }).success
      ).toBe(false);
    });

    it('preserves condition-only discrepancy notes when received quantities equal dispatched quantities', async () => {
      process.env.DELIVERIES_TABLE = 'DeliveriesTest';
      process.env.NGO_REQUESTS_TABLE = 'NgoRequestsTest';
      process.env.INVENTORY_TABLE_NAME = 'InventoryTest';
      process.env.AUDIT_LOGS_TABLE = 'AuditTest';
      process.env.IDEMPOTENCY_KEYS_TABLE = 'IdempotencyTest';
      delete process.env.EVENT_BUS_NAME;

      const sendMock = vi.fn();
      vi.spyOn(dynamodbModule, 'getDynamoDbClient').mockReturnValue({ send: sendMock } as never);

      // 1. readOperation -> miss; 2. getDeliveryById -> IN_TRANSIT; 3. TransactWrite -> ok
      sendMock
        .mockResolvedValueOnce({ Item: undefined })
        .mockResolvedValueOnce({
          Item: {
            deliveryId: 'DEL-1',
            requestId: 'REQ-1',
            ngoId: 'ngo-1',
            assignedVolunteerId: 'vol-1',
            status: 'IN_TRANSIT',
            approvedItems: [{ category: 'WINTER_JACKETS', quantity: 3 }],
            reservedAllocations: [{ locationId: 'LOC-01', category: 'WINTER_JACKETS', quantity: 3 }],
            createdAt: '2026-12-18T10:00:00.000Z',
            updatedAt: '2026-12-18T10:00:00.000Z',
          },
        })
        .mockResolvedValueOnce({});

      const updated = await transitionDelivery(
        'confirm',
        'ngo-1',
        'DEL-1',
        { quantities: [3], discrepancy: 'One jacket arrived damp' },
        randomUUID()
      );
      expect(updated.status).toBe('DISCREPANCY');
      expect(updated.discrepancy?.reason).toBe('One jacket arrived damp');
      expect(updated.discrepancy?.items[0].receivedQuantity).toBe(3);
      expect(updated.discrepancy?.items[0].missingQuantity).toBe(0);
    });

    it('rejects foreign or malformed pagination cursors in DeliveriesService', async () => {
      const service = new DeliveriesService({} as DeliveriesRepository, {} as NgoRequestsRepository);
      const foreignNgoCursor = Buffer.from(
        JSON.stringify({ deliveryId: 'DEL-1', ngoId: 'ngo-other', createdAt: '2026-12-18T10:00:00.000Z' })
      ).toString('base64url');
      await expect(
        service.listNgoDeliveries('ngo-1', { limit: 20, nextToken: foreignNgoCursor })
      ).rejects.toBeInstanceOf(ValidationError);

      const foreignVolCursor = Buffer.from(
        JSON.stringify({ deliveryId: 'DEL-1', assignedVolunteerId: 'vol-other', createdAt: '2026-12-18T10:00:00.000Z' })
      ).toString('base64url');
      await expect(
        service.listVolunteerDeliveries('vol-1', { limit: 20, nextToken: foreignVolCursor })
      ).rejects.toBeInstanceOf(ValidationError);
    });

    it('rejects zero-delta stock adjustments and filters admin audits by query params', async () => {
      process.env.AUDIT_LOGS_TABLE = 'AuditTest';

      const zeroEvent = createApiGatewayEvent({
        userId: 'admin-1',
        roles: ['ADMIN'],
        pathParameters: { category: 'blankets' },
        body: { locationId: 'LOC-01', delta: 0, reason: 'No-op adjustment' },
      });
      expectErrorResponse(await adjustInventory(zeroEvent), 400, 'VALIDATION_ERROR');

      const sendMock = vi.fn().mockResolvedValueOnce({
        Items: [
          {
            auditId: 'A1',
            entityType: 'DONATION',
            entityId: 'D-1',
            action: 'DONATION_SUBMITTED',
            actorId: 'anonymous',
            actorRole: 'ANONYMOUS_DONOR',
            timestamp: '2026-12-18T10:00:00.000Z',
          },
          {
            auditId: 'A2',
            entityType: 'INVENTORY',
            entityId: 'LOC-01:blankets',
            action: 'STOCK_ADJUSTED',
            actorId: 'admin-1',
            actorRole: 'ADMIN',
            timestamp: '2026-12-18T11:00:00.000Z',
          },
        ],
      });
      vi.spyOn(dynamodbModule, 'getDynamoDbClient').mockReturnValue({ send: sendMock } as never);

      const auditEvent = createApiGatewayEvent({
        userId: 'admin-1',
        roles: ['ADMIN'],
        queryStringParameters: { entityType: 'INVENTORY', performedBy: 'admin-1' },
      });
      const res = expectSuccessResponse<{ auditId: string }[]>(await listAudits(auditEvent), 200);
      expect(res.data.map((row) => row.auditId)).toEqual(['A2']);
    });
  });
});
