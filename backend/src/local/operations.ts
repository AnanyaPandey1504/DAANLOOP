import { approvalInput as registrationApprovalInput, newRegistration, publicRegistration, registrationAccountName, registrationInput, requestIdInput, type RegistrationRequest } from '../modules/registration/registration';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { canonicalJson } from '../shared/canonical-json';
import { type createDonations } from './donations';
import { fail, type LocalRequest } from './http';
import { createAccounts, demoAccountId } from './accounts';
import { createInventory, requestCategories, stockName } from './inventory';
import { LocalCollectionRepository, LocalNgoRequestsRepository, LocalDeliveriesRepository, LocalNotificationsRepository } from './repositories';
import type { LocalDatabase } from './database';
import { buildAuditLogItem, type AuditLogEntry } from '../shared/audit';
import type { UserRole } from '../shared/auth';
import type { CollectionBatch } from '../types/collection.types';
import { CollectionService } from '../services/collectionService';
import { createCollectionBatchSchema } from '../validators/collectionValidators';
import { NgoRequestsService } from '../modules/ngo-requests/ngo-requests.service';
import { createNgoRequestSchema, listNgoRequestsQuerySchema } from '../modules/ngo-requests/ngo-requests.schema';
import type { NgoRequestRecord } from '../modules/ngo-requests/ngo-requests.types';
import { AdminRequestsService } from '../modules/admin-requests/admin-requests.service';
import { approveNgoRequestBodySchema, rejectNgoRequestBodySchema } from '../modules/admin-requests/admin-requests.schema';
import { DeliveriesService } from '../modules/deliveries/deliveries.service';
import { deliveryView } from '../modules/deliveries/delivery-view';
import type { DeliveryRecord, DeliveryMutationResult } from '../modules/deliveries/deliveries.types';
import { listDeliveriesQuerySchema, reportDiscrepancyBodySchema } from '../modules/deliveries/deliveries.schema';
import { NotificationsService } from '../modules/notifications/notifications.service';
import { NotificationEventsService } from '../modules/notifications/notification-events.service';
import { NOTIFICATION_EVENT_TYPES, type NotificationRecord } from '../modules/notifications/notifications.types';
import { listNotificationsQuerySchema } from '../modules/notifications/notifications.schema';

const id = z.string().min(1).max(100);
import { donationInspectionSchema as verificationInput } from '../validators/donation-inspections';

type LocalBatch = CollectionBatch;
const approvalInput = z.union([approveNgoRequestBodySchema, z.object({ quantities: z.array(z.number().int().nonnegative()) })]);
const confirmInput = z.object({ quantities: z.array(z.number().int().nonnegative()).optional(), discrepancy: z.string().trim().max(500).optional() });

export function createOperations(database: LocalDatabase, donations: ReturnType<typeof createDonations>, audits: Map<string, AuditLogEntry>) {
  const { locations } = donations;
  const accounts = createAccounts(database);
  const inventory = createInventory(database, locations.map((location) => location.locationId));
  const registrations = database.table<RegistrationRequest>('RegistrationRequests');
  const requests = database.table<NgoRequestRecord>('NgoRequests');
  const batches = database.table<LocalBatch>('CollectionBatches');
  const deliveries = database.table<DeliveryRecord>('Deliveries');
  const notifications = database.table<NotificationRecord>('Notifications');
  const completed = database.table<{ route: string; input: string; result: unknown }>('IdempotencyKeys');
  const collectionRepository = new LocalCollectionRepository(batches, donations.records);
  const collection = new CollectionService(collectionRepository, collectionRepository);
  const ngoRepository = new LocalNgoRequestsRepository(requests);
  const deliveryRepository = new LocalDeliveriesRepository(deliveries, requests);
  const notificationsRepository = new LocalNotificationsRepository(notifications);
  const ngoRequests = new NgoRequestsService(ngoRepository, {
    getAvailableStock: async (name) => requestCategories.includes(name) ? inventory.available(name) : null,
  });
  const adminRequests = new AdminRequestsService(ngoRepository, {
    reserveStock: async (allocations) => {
      inventory.move(allocations, 'available', 'reserved');
      return allocations;
    },
  });
  const deliveryService = new DeliveriesService(deliveryRepository, ngoRepository, {
    markPickedUp: async (allocations) => inventory.move(allocations, 'reserved', 'pickedUp'),
    markInTransit: async (allocations) => inventory.move(allocations, 'pickedUp', 'inTransit'),
    confirmDelivered: async (allocations) => inventory.move(allocations, 'inTransit', 'delivered'),
    recordDiscrepancy: async (_allocations, items) => {
      for (const item of items) {
        if (item.receivedQuantity) inventory.move([{ ...item, quantity: item.receivedQuantity }], 'inTransit', 'delivered');
        if (item.missingQuantity) inventory.move([{ ...item, quantity: item.missingQuantity }], 'inTransit', 'missing');
      }
    },
  });
  const notificationService = new NotificationsService(notificationsRepository);
  const events = new NotificationEventsService(notificationsRepository, ngoRepository, deliveryRepository, {
    getAdminUserIds: async () => accounts.list('ADMIN').filter((account) => account.active).map((account) => account.id),
    getVolunteerUserIds: async () => accounts.list('VOLUNTEER').filter((account) => account.active).map((account) => account.id),
  });

  async function recordAudit(entry: AuditLogEntry) {
    audits.set(entry.auditId, entry);
    const type = entry.action === 'NGO_REQUEST_CREATED' ? 'NGO_REQUEST_SUBMITTED' : entry.action;
    if ((NOTIFICATION_EVENT_TYPES as readonly string[]).includes(type)) {
      await events.processEventBridgeEvent(entry.auditId, type, { entityId: entry.entityId, occurredAt: entry.timestamp, metadata: entry.metadata });
    }
  }

  const activeDonations = () => [...donations.records.values()].filter((record) => record.status !== 'DRAFT');
  const batchView = (batch: LocalBatch) => ({
    ...batch, inspections: batch.verification?.inspections, id: batch.batchId,
    assigned: Boolean(batch.assignedVolunteerId),
    status: batch.status === 'ASSIGNED' ? 'CREATED' : batch.status === 'PARTIALLY_VERIFIED' ? 'VERIFIED' : batch.status,
    donations: batch.donationIds.map((donationId) => ({ donationId, declaredItems: donations.records.get(donationId)!.declaredItems })),
  });
  function volunteerId(value: string) {
    const volunteer = accounts.getAccount(value);
    if (volunteer.role !== 'VOLUNTEER' || !volunteer.active) return fail(400, 'Choose an active volunteer.');
    return volunteer.id;
  }
  function getRequest(requestId: string) { return requests.get(requestId) ?? fail(404, 'Request not found.'); }
  function getDelivery(deliveryId: string) { return deliveries.get(deliveryId) ?? fail(404, 'Delivery not found.'); }

  async function handle(ctx: LocalRequest): Promise<unknown> {
    const { method, req, res, parts, url } = ctx;
    const [area, resource, entityId, action] = parts;

    if (area === 'auth') {
      if (method === 'POST' && resource === 'login') return accounts.login(await ctx.json());
      if (method === 'POST' && resource === 'logout') {
        accounts.logout(req.headers.authorization);
        return { signedOut: true };
      }
    }
    if (area === 'registration-requests' && method === 'POST' && !resource) {
      const parsed = registrationInput.parse(await ctx.json());
      const request = newRegistration(parsed);
      if (!registrations.has(request.requestId)) {
        const pendingAccount = accounts.createPending({
          name: registrationAccountName(request),
          email: request.email,
          role: request.role,
          password: parsed.password,
        });
        if (pendingAccount) {
          registrations.set(request.requestId, { ...request, accountId: pendingAccount.id, passwordConfigured: true });
        }
      }
      res.statusCode = 202;
      return { submitted: true };
    }
    const account = accounts.authenticate(req.headers.authorization);
    const requireRole = (...allowed: UserRole[]) => {
      if (!account) return fail(401, 'Sign in to your staff account.');
      if (!allowed.includes(account.role)) return fail(403, 'Your role cannot perform this action.');
      if (!account.active) return fail(403, 'This demo account is paused. Ask an admin to resume it.');
      return account;
    };
    const audit = (entityType: string, entityId: string, action: string, metadata?: Record<string, unknown>) => recordAudit(
      buildAuditLogItem({ entityType, entityId, action, actorId: account!.id, actorRole: account!.role, metadata }),
    );
    async function once<T>(validate: (input: unknown) => T, run: (input: T) => unknown | Promise<unknown>) {
      const key = z.string().uuid().parse(req.headers['idempotency-key']);
      const input = validate(await ctx.json());
      const scope = account!.id + ':' + key;
      const previous = completed.get(scope);
      const serialized = canonicalJson(input);
      if (previous) {
        if (previous.route !== url.pathname || previous.input !== serialized) return fail(409, 'This idempotency key is already in use.');
        return previous.result;
      }
      const result = structuredClone(await run(input));
      completed.set(scope, { route: url.pathname, input: serialized, result });
      return result;
    }
    async function maybeOnce<T>(validate: (input: unknown) => T, run: (input: T) => unknown | Promise<unknown>) {
      const rawKey = req.headers['idempotency-key'];
      if (typeof rawKey === 'string' && rawKey.trim().length > 0) {
        return once(validate, run);
      }
      return run(validate(await ctx.json()));
    }

    if (area === 'admin' && resource === 'registration-requests') {
      const actor = requireRole('ADMIN');
      if (method === 'GET' && !entityId) {
        return [...registrations.values()]
          .filter((row) => row.status !== 'CREATING')
          .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt))
          .map(publicRegistration);
      }
      if (method === 'POST' && entityId && (action === 'approve' || action === 'reject')) {
        const request = registrations.get(requestIdInput.parse(entityId)) ?? fail(404, 'Registration request not found.');
        if ((request.status === 'APPROVED' && action === 'approve') || (request.status === 'REJECTED' && action === 'reject')) return publicRegistration(request);
        if (request.status !== 'PENDING') return fail(409, 'This registration has already been reviewed.');
        let staff;
        if (action === 'approve') {
          const { password } = registrationApprovalInput.parse(await ctx.jsonOrEmpty({}));
          if (request.passwordConfigured && request.accountId) {
            staff = accounts.activatePending(request.accountId);
          } else {
            if (!password) return fail(400, 'Enter an initial password for this registration request.');
            staff = accounts.create({ name: registrationAccountName(request), email: request.email, role: request.role, password });
          }
        } else if (request.passwordConfigured && request.accountId) {
          accounts.deletePending(request.accountId);
        }
        const reviewed: RegistrationRequest = { ...request, status: staff ? 'APPROVED' : 'REJECTED', reviewedAt: new Date().toISOString(), reviewedBy: actor.id, ...(staff ? { accountId: staff.id } : {}) };
        registrations.set(request.requestId, reviewed);
        await audit('REGISTRATION_REQUEST', request.requestId, staff ? 'REGISTRATION_APPROVED' : 'REGISTRATION_REJECTED');
        return publicRegistration(reviewed);
      }
    }

    if (area === 'notifications') {
      const actor = requireRole('NGO', 'VOLUNTEER', 'ADMIN');
      if (method === 'GET' && !resource) {
        const result = await notificationService.listForUser(actor.id, listNotificationsQuerySchema.parse(Object.fromEntries(url.searchParams)));
        if (result.nextToken) ctx.meta = { nextToken: result.nextToken };
        return result.items.map((entry) => ({ ...entry, id: entry.notificationId, read: entry.isRead }));
      }
      if (method === 'POST' && entityId === 'read') {
        const result = await notificationService.markAsRead(actor.id, resource);
        await recordAudit(result.auditLog);
        return { read: true };
      }
    }

    if (method === 'GET' && area === 'inventory') {
      requireRole('ADMIN', 'VOLUNTEER');
      if (resource === 'locations') return locations.map(({ locationId, locationName }) => ({
        locationId, locationName, inventory: inventory.byLocation().filter((row) => row.locationId === locationId),
      }));
      if (resource === 'summary' || !resource) return inventory.rows();
    }

    if (area === 'volunteers') {
      const actor = requireRole('ADMIN', 'VOLUNTEER');
      if (method === 'GET' && resource === 'me') return accounts.publicAccount(actor);
      if (method === 'GET' && resource === 'tasks') return {
        batches: [...batches.values()].filter((batch) => actor.role === 'ADMIN' || batch.status === 'CREATED' || batch.assignedVolunteerId === actor.id).map(batchView),
        deliveries: [...deliveries.values()].filter((delivery) => actor.role === 'ADMIN' || delivery.assignedVolunteerId === actor.id).map(deliveryView),
      };
      if (method === 'GET' && resource === 'pending-donations') return activeDonations().filter((record) =>
        record.status === 'PENDING_COLLECTION' && !record.batchId && (!url.searchParams.has('locationId') || url.searchParams.get('locationId') === record.locationId),
      );
      if (method === 'GET' && resource === 'donations') {
        const donation = activeDonations().find((record) => record.donationId === entityId) ?? fail(404, 'Donation not found.');
        if (action === 'photo') {
          ctx.binary = donations.photos.get(donation.donationId) ?? fail(404, 'Photo not found.');
          return true;
        }
        return donation;
      }
      if (method === 'GET' && resource === 'deliveries') return [...deliveries.values()].filter((row) => row.assignedVolunteerId === actor.id || actor.role === 'ADMIN').map(deliveryView);
      if (method === 'POST' && resource === 'deliveries' && (action === 'pickup' || action === 'dispatch')) {
        const volunteerActor = requireRole('VOLUNTEER');
        const result = action === 'pickup' ? await deliveryService.pickupDelivery(volunteerActor.id, entityId) : await deliveryService.dispatchDelivery(volunteerActor.id, entityId);
        await recordAudit(result.auditLog);
        return deliveryView(result.delivery);
      }
    }

    if (area === 'collection-batches') {
      const actor = requireRole('ADMIN', 'VOLUNTEER');
      if (method === 'GET' && resource) {
        const batch = batches.get(resource) ?? fail(404, 'Batch not found.');
        if (actor.role !== 'ADMIN' && batch.assignedVolunteerId && batch.assignedVolunteerId !== actor.id) return fail(404, 'Batch not found.');
        return batchView(batch);
      }
      if (method === 'POST' && !resource) {
        const input = createCollectionBatchSchema.parse(await ctx.json());
        for (const donationId of input.donationIds) {
          const donation = donations.records.get(donationId);
          if (!donation || donation.status !== 'PENDING_COLLECTION' || donation.batchId || donation.locationId !== input.locationId) {
            return fail(409, 'All selected donations must be unassigned and at the same location.');
          }
        }
        const batch = await collection.createBatch(input);
        await audit('COLLECTION_BATCH', batch.batchId, 'BATCH_CREATED');
        return batchView(batch);
      }
      if (method === 'POST' && resource) {
        if (entityId === 'cancel') requireRole('ADMIN');
        const batch = batches.get(resource) ?? fail(404, 'Batch not found.');
        if (entityId === 'cancel') {
          const updated = await collection.cancelBatch(resource);
          await audit('COLLECTION_BATCH', resource, 'BATCH_CANCELLED', { volunteerId: updated.assignedVolunteerId });
          return batchView(updated);
        }
        if (entityId === 'assign') {
          if (batch.status !== 'CREATED') return fail(409, 'Batch is already assigned.');
          const input = z.object({ volunteerId: id.optional() }).parse(await ctx.jsonOrEmpty());
          const targetId = actor.role === 'ADMIN' ? volunteerId(input.volunteerId ?? demoAccountId('VOLUNTEER')) : actor.id;
          if (actor.role === 'VOLUNTEER' && input.volunteerId && input.volunteerId !== actor.id) return fail(403, 'Volunteers can only assign themselves.');
          const updated = await collection.assignBatch(resource, { volunteerId: targetId });
          await audit('COLLECTION_BATCH', resource, 'BATCH_ASSIGNED', { volunteerId: targetId });
          return batchView(updated);
        }
        if (actor.role !== 'ADMIN' && batch.assignedVolunteerId !== actor.id) return fail(403, 'You are not assigned to this batch.');
        const assignee = batch.assignedVolunteerId ?? fail(409, 'Assign the batch first.');
        if (entityId === 'collect') {
          if (batch.status !== 'ASSIGNED') return fail(409, 'The batch must be assigned before collection.');
          const updated = await collection.collectBatch(resource, assignee);
          await audit('COLLECTION_BATCH', resource, 'BATCH_COLLECTED');
          return batchView(updated);
        }
        if (entityId === 'verify') return once((input) => verificationInput.parse(input), async ({ donations: inspections }) => {
          if (batch.status !== 'COLLECTED') return fail(409, 'Collect the batch before verifying it.');
          const updated = await collection.verifyDonations(resource, assignee, inspections);
          const verifiedAt = updated.verification!.verifiedAt;
          for (const { donationId, items } of inspections) {
            for (const row of items) inventory.credit(batch.locationId, row.category, row.quantity);
            const donation = donations.records.get(donationId)!;
            donation.status = items.every((row) => row.rejected === 0) ? 'VERIFIED' : items.every((row) => row.quantity === 0) ? 'REJECTED' : 'PARTIALLY_VERIFIED';
            donation.verifiedItems = items.map((row) => ({ category: row.category, usableQuantity: row.quantity, rejectedQuantity: row.rejected, ...(row.reason ? { reason: row.reason } : {}) }));
            donation.verifiedAt = verifiedAt;
            donation.verificationNote = 'Physically verified as part of a collection batch.';
          }
          await audit('COLLECTION_BATCH', resource, 'BATCH_VERIFIED', { items: updated.verification!.items });
          return batchView(batch);
        });
      }
    }

    if (area === 'ngos') {
      const actor = requireRole('NGO');
      if (method === 'GET' && resource === 'me') return { ...accounts.publicAccount(actor), ngoId: actor.id };
      if (method === 'GET' && resource === 'inventory') return inventory.rows().map(({ category, available }) => ({ category, available }));
      if (method === 'GET' && resource === 'deliveries') {
        if (entityId) return deliveryView(await deliveryService.getNgoDelivery(actor.id, entityId));
        const query = listDeliveriesQuerySchema.parse(Object.fromEntries(url.searchParams));
        const result = await deliveryService.listNgoDeliveries(actor.id, query);
        ctx.meta = { limit: query.limit, ...(result.nextToken ? { nextToken: result.nextToken } : {}) };
        return result.items.map(deliveryView);
      }
      if (method === 'POST' && resource === 'deliveries' && (action === 'confirm' || action === 'discrepancy')) {
        return once((input) => action === 'discrepancy' ? reportDiscrepancyBodySchema.parse(input) : confirmInput.parse(input), async (input) => {
          if (action === 'discrepancy') {
            const result = await deliveryService.reportDiscrepancy(actor.id, entityId, reportDiscrepancyBodySchema.parse(input));
            await recordAudit(result.auditLog);
            return deliveryView(result.delivery);
          }
          return confirm(actor.id, entityId, confirmInput.parse(input));
        });
      }
      if (resource === 'requests') {
        if (method === 'POST' && !entityId) {
          const request = await maybeOnce((raw) => createNgoRequestSchema.parse(raw), async (input) => {
            const result = await ngoRequests.createRequest(actor.id, input);
            await recordAudit(result.auditLog);
            return result.request;
          });
          res.statusCode = 201;
          return request;
        }
        if (method === 'GET' && !entityId) {
          const query = listNgoRequestsQuerySchema.parse(Object.fromEntries(url.searchParams));
          const result = await ngoRequests.listRequestsForNgo(actor.id, query);
          ctx.meta = { limit: query.limit, ...(result.nextToken ? { nextToken: result.nextToken } : {}) };
          return result.items;
        }
        if (method === 'GET' && !action) return ngoRequests.getRequestForNgo(actor.id, entityId);
        if (method === 'POST' && action === 'cancel') {
          const request = await ngoRequests.getRequestForNgo(actor.id, entityId);
          if (request.status === 'PENDING') {
            const result = await ngoRequests.cancelRequestForNgo(actor.id, entityId);
            await recordAudit(result.auditLog);
            return result.request;
          }
          if (!['APPROVED', 'PARTIALLY_APPROVED'].includes(request.status) || [...deliveries.values()].some((row) => row.requestId === entityId)) {
            return fail(409, 'Only pending or approved requests before delivery assignment can be cancelled.');
          }
          inventory.move(request.reservedAllocations ?? [], 'reserved', 'available');
          Object.assign(request, { status: 'CANCELLED', cancelledAt: new Date().toISOString() });
          await audit('NGO_REQUEST', entityId, 'NGO_REQUEST_CANCELLED');
          return request;
        }
      }
    }

    if (area === 'admin') {
      const actor = requireRole('ADMIN');
      if (method === 'GET' && resource === 'dashboard') return {
        donations: activeDonations(), batches: [...batches.values()].map(batchView), requests: [...requests.values()],
        inventory: inventory.rows(), inventoryByLocation: inventory.byLocation(), locations, deliveries: [...deliveries.values()].map(deliveryView),
        audits: [...audits.values()].reverse().map((entry) => ({ ...entry, subject: entry.entityId, role: entry.actorRole, at: entry.timestamp })),
        volunteers: accounts.list('VOLUNTEER'), ngos: accounts.list('NGO'),
        registrations: [...registrations.values()].filter((row) => row.status !== 'CREATING').sort((a, b) => b.requestedAt.localeCompare(a.requestedAt)).map(publicRegistration),
      };
      if (method === 'GET' && resource === 'donations') return entityId ? activeDonations().find((row) => row.donationId === entityId) ?? fail(404, 'Donation not found.') : activeDonations();
      if (method === 'GET' && resource === 'requests') return entityId ? getRequest(entityId) : [...requests.values()];
      if (method === 'GET' && resource === 'deliveries') return entityId ? deliveryView(getDelivery(entityId)) : [...deliveries.values()].map(deliveryView);
      if (method === 'GET' && resource === 'analytics') return {
        inspectedDonations: activeDonations().filter((row) => ['VERIFIED', 'PARTIALLY_VERIFIED', 'REJECTED', 'COMPLETED'].includes(row.status)).length,
        completedDeliveries: [...deliveries.values()].filter((row) => ['DELIVERED', 'DISCREPANCY'].includes(row.status)).length,
        inventory: inventory.rows(),
      };
      if (method === 'GET' && resource === 'audit') {
        const entityType = url.searchParams.get('entityType') ?? undefined;
        const entityIdFilter = url.searchParams.get('entityId') ?? undefined;
        const performedBy = url.searchParams.get('performedBy') ?? undefined;
        return [...audits.values()]
          .filter((entry) => {
            if (entityType && entry.entityType !== entityType) return false;
            if (entityIdFilter && entry.entityId !== entityIdFilter) return false;
            if (performedBy && entry.actorId !== performedBy) return false;
            return true;
          })
          .reverse();
      }
      if (resource === 'volunteers' || resource === 'ngos') {
        const directoryRole = resource === 'volunteers' ? 'VOLUNTEER' : 'NGO';
        if (method === 'GET' && !entityId) return accounts.list(directoryRole);
        if (method === 'POST' && !entityId) {
          const input = z.object({ name: z.string(), email: z.string(), password: z.string() }).parse(await ctx.json());
          const user = accounts.create({ ...input, role: directoryRole });
          res.statusCode = 201;
          await audit('STAFF_ACCOUNT', user.id, 'ACCOUNT_CREATED');
          return user;
        }
        if (entityId) {
          const user = accounts.getAccount(entityId === 'demo' ? demoAccountId(directoryRole) : entityId);
          if (user.role !== directoryRole) return fail(404, 'Account not found.');
          if (method === 'GET') return accounts.publicAccount(user);
          if (method === 'PATCH') {
            const { active } = z.object({ active: z.boolean() }).parse(await ctx.json());
            const updated = accounts.setActive(user.id, active);
            await audit('STAFF_ACCOUNT', user.id, active ? 'ACCOUNT_RESUMED' : 'ACCOUNT_PAUSED');
            return updated;
          }
        }
      }
      if (method === 'PATCH' && resource === 'locations') {
        const location = locations.find((row) => row.locationId === entityId) ?? fail(404, 'Drop point not found.');
        if (action === 'rotate-qr') {
          location.qrReference = 'qr_' + randomBytes(18).toString('base64url');
          await audit('LOCATION', location.locationId, 'LOCATION_QR_ROTATED');
        } else {
          const input = z.object({ active: z.boolean().optional(), storageNote: z.string().trim().max(200).optional() }).refine((row) => row.active !== undefined || row.storageNote !== undefined).parse(await ctx.json());
          Object.assign(location, input);
          await audit('LOCATION', location.locationId, input.active === undefined ? 'LOCATION_STORAGE_UPDATED' : input.active ? 'LOCATION_ENABLED' : 'LOCATION_PAUSED');
        }
        return location;
      }
      if (method === 'PATCH' && resource === 'inventory') {
        const name = stockName(entityId);
        return maybeOnce((raw) => {
          const parsed = z.object({
            delta: z.number().int().min(-5000).max(5000), reason: z.string().trim().min(1).max(200), locationId: id.default(locations[0].locationId),
          }).parse(raw);
          if (parsed.delta === 0) return fail(400, 'Quantity change must be non-zero.');
          return parsed;
        }, async ({ delta, reason, locationId }) => {
          const row = inventory.credit(locationId, name, delta);
          await audit('INVENTORY', locationId + ':' + name, 'STOCK_ADJUSTED', { reason, delta });
          return row;
        });
      }
      if (method === 'POST' && resource === 'requests') {
        if (action === 'reject') {
          const { reason } = rejectNgoRequestBodySchema.parse(await ctx.jsonOrEmpty({ reason: 'Request declined by admin.' }));
          const result = await adminRequests.rejectRequest(actor.id, entityId, reason);
          await recordAudit(result.auditLog);
          return result.request;
        }
        if (action === 'approve') return once((input) => approvalInput.parse(input), async (input) => {
          const request = getRequest(entityId);
          let plan;
          if ('quantities' in input) {
            if (input.quantities.length !== request.requestedItems.length) return fail(400, 'Enter an approved quantity for each requested category.');
            const approvedItems = request.requestedItems.map((row, index) => ({ category: row.category, quantity: input.quantities[index] })).filter((row) => row.quantity > 0);
            plan = approveNgoRequestBodySchema.parse({ approvedItems, allocations: inventory.allocate(approvedItems) });
          } else {
            plan = input;
          }
          const result = await adminRequests.approveRequest(actor.id, entityId, plan);
          await recordAudit(result.auditLog);
          return result.request;
        });
      }
      if (method === 'POST' && resource === 'deliveries') {
        if (!entityId) {
          const input = z.object({ requestId: id, volunteerId: id.optional() }).parse(await ctx.json());
          const created = await deliveryService.createDelivery(actor.id, input.requestId);
          await recordAudit(created.auditLog);
          // Existing clients request creation and assignment together; an empty assignment is supported explicitly.
          const assigned = await deliveryService.assignVolunteer(actor.id, created.delivery.deliveryId, volunteerId(input.volunteerId ?? demoAccountId('VOLUNTEER')));
          await recordAudit(assigned.auditLog);
          return deliveryView(assigned.delivery);
        }
        if (action === 'assign') {
          const input = z.object({ volunteerId: id }).parse(await ctx.json());
          const result = await deliveryService.assignVolunteer(actor.id, entityId, volunteerId(input.volunteerId));
          await recordAudit(result.auditLog);
          return deliveryView(result.delivery);
        }
      }
    }

    // Existing browser links and the local integration test use these short delivery paths.
    if (area === 'deliveries' && method === 'POST') {
      if (entityId === 'confirm') {
        const actor = requireRole('NGO');
        return once((input) => confirmInput.parse(input), (input) => confirm(actor.id, resource, input));
      }
      const actor = requireRole('ADMIN', 'VOLUNTEER');
      const delivery = getDelivery(resource);
      const volunteer = actor.role === 'ADMIN' ? delivery.assignedVolunteerId ?? fail(409, 'Delivery is not assigned.') : actor.id;
      let result: DeliveryMutationResult;
      if (entityId === 'pickup') result = await deliveryService.pickupDelivery(volunteer, resource);
      else if (entityId === 'dispatch') result = await deliveryService.dispatchDelivery(volunteer, resource);
      else return fail(404, 'Unknown delivery action.');
      await recordAudit(result.auditLog);
      return deliveryView(result.delivery);
    }

    async function confirm(ngoId: string, deliveryId: string, input: z.infer<typeof confirmInput>) {
      const delivery = await deliveryService.getNgoDelivery(ngoId, deliveryId);
      const quantities = input.quantities ?? delivery.approvedItems.map((item) => item.quantity);
      if (quantities.length !== delivery.approvedItems.length || quantities.some((quantity, index) => quantity > delivery.approvedItems[index].quantity)) {
        return fail(400, 'Received quantities must be within the dispatched quantities.');
      }
      let result: DeliveryMutationResult;
      const hasShortfall = quantities.some((quantity, index) => quantity < delivery.approvedItems[index].quantity);
      const discrepancyNote = input.discrepancy?.trim();
      if (hasShortfall || discrepancyNote) {
        const remaining = new Map(delivery.approvedItems.map((item, index) => [stockName(item.category), quantities[index]]));
        const items = delivery.reservedAllocations.map((allocation) => {
          const key = stockName(allocation.category);
          const receivedQuantity = Math.min(allocation.quantity, remaining.get(key) ?? 0);
          remaining.set(key, (remaining.get(key) ?? 0) - receivedQuantity);
          return { locationId: allocation.locationId, category: allocation.category, receivedQuantity, missingQuantity: allocation.quantity - receivedQuantity };
        });
        result = await deliveryService.reportDiscrepancy(ngoId, deliveryId, reportDiscrepancyBodySchema.parse({ items, reason: discrepancyNote }));
      } else {
        result = await deliveryService.confirmDelivery(ngoId, deliveryId);
      }
      await recordAudit(result.auditLog);
      return deliveryView(result.delivery);
    }
  }
  return { handle, processAudit: recordAudit };
}
