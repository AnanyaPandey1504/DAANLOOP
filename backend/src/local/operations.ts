import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { category, type Item, type createDonations } from './donations';
import { fail, type LocalRequest } from './http';

const roles = ['ADMIN', 'VOLUNTEER', 'NGO'] as const;
const demoNgoId = 'demo-ngo-sub-001';
const stockCategory = z.enum([...category.options, 'thermals', 'socks']);
type StockCategory = z.infer<typeof stockCategory>;
type StockItem = { category: StockCategory; quantity: number };
type Stock = Record<'available' | 'reserved' | 'pickedUp' | 'inTransit' | 'delivered' | 'missing', number>;
type RequestStatus = 'PENDING' | 'APPROVED' | 'PARTIALLY_APPROVED' | 'REJECTED' | 'CANCELLED' | 'COMPLETED';
interface RequestRecord {
  requestId: string;
  ngoId: string;
  requestedItems: { category: string; quantity: number }[];
  approvedItems?: StockItem[];
  status: RequestStatus;
  urgent: boolean;
  notes?: string;
  requestedAt: string;
  cancelledAt?: string;
}
interface Batch {
  id: string;
  locationId: string;
  donationIds: string[];
  donations: { donationId: string; declaredItems: Item[] }[];
  assigned: boolean;
  status: 'CREATED' | 'COLLECTED' | 'VERIFIED';
  verification?: (Item & { rejected: number; reason?: string })[];
}
interface Delivery {
  id: string;
  requestId: string;
  items: StockItem[];
  status: 'ASSIGNED' | 'PICKED_UP' | 'IN_TRANSIT' | 'DELIVERED';
  received?: StockItem[];
  discrepancy?: string;
}

const id = z.string().min(1).max(100);
const checkedItem = z.object({ category, quantity: z.number().int().nonnegative(), rejected: z.number().int().nonnegative(), reason: z.string().trim().max(200).optional() });
const verificationInput = z.object({
  donations: z.array(z.object({ donationId: id, items: z.array(checkedItem).min(1).max(category.options.length) })).min(1).max(100),
});

const requestCategories = stockCategory.options.map((name) => name === 'jackets' ? 'WINTER_JACKETS' : name.toUpperCase());
const requestCategory = z.string().refine((name) => requestCategories.includes(name), 'Choose a supported clothing category.');
const stockName = (name: string) => stockCategory.parse(name === 'WINTER_JACKETS' ? 'jackets' : name.toLowerCase());

export function createOperations(donations: ReturnType<typeof createDonations>) {
  const { locations } = donations;
  const inventory = new Map<StockCategory, Stock>(stockCategory.options.map((name) => [name, { available: 0, reserved: 0, pickedUp: 0, inTransit: 0, delivered: 0, missing: 0 }]));
  const directory = {
    VOLUNTEER: { name: 'Demo volunteer', active: true },
    NGO: { name: 'Demo NGO', active: true },
  };
  const notifications: { id: string; recipient: 'VOLUNTEER' | 'NGO'; message: string; read: boolean; createdAt: string }[] = [];
  const notify = (recipient: 'VOLUNTEER' | 'NGO', message: string) => {
    notifications.push({ id: randomUUID(), recipient, message, read: false, createdAt: new Date().toISOString() });
  };
  const requests = new Map<string, RequestRecord>();
  const batches = new Map<string, Batch>();
  const deliveries = new Map<string, Delivery>();
  const audits: { action: string; subject: string; role: string; at: string }[] = [];
  const completed = new Map<string, { route: string; input: string; result: unknown }>();

  const stock = (name: StockCategory) => inventory.get(name)!;
  const stockRows = () => [...inventory].map(([category, counts]) => ({ category, ...counts }));
  const activeDonations = () => [...donations.records.values()].filter((record) => record.status !== 'DRAFT');
  const move = (items: StockItem[], from: keyof Stock, to: keyof Stock) => {
    for (const item of items) {
      stock(item.category)[from] -= item.quantity;
      stock(item.category)[to] += item.quantity;
    }
  };

  return async function handle(ctx: LocalRequest): Promise<unknown> {
    const { method, req, res, parts, url } = ctx;
    const [area, resource, entityId, action] = parts;
    const protectedAreas = ['admin', 'volunteers', 'collection-batches', 'inventory', 'ngos', 'deliveries', 'notifications'];
    if (!protectedAreas.includes(area)) return;
    const role = roles.find((candidate) => req.headers.authorization === 'Bearer local-demo-' + candidate.toLowerCase());
    const requireRole = (...allowed: typeof roles[number][]) => {
      if (!role) return fail(401, 'Sign in to a local demo role.');
      if (!allowed.includes(role)) return fail(403, 'Your role cannot perform this action.');
      if (role !== 'ADMIN' && !directory[role].active) return fail(403, 'This demo account is paused. Ask a demo admin to resume it.');
    };
    const recordAudit = (action: string, subject: string) => {
      audits.push({ action, subject, role: role!, at: new Date().toISOString() });
    };
    async function once<T>(validate: (input: unknown) => T, run: (input: T) => unknown) {
      const key = z.string().uuid().parse(req.headers['idempotency-key']);
      const input = validate(await ctx.json());
      const scope = role + ':' + key;
      const existing = completed.get(scope);
      const serialized = JSON.stringify(input);
      if (existing) {
        if (existing.route !== url.pathname || existing.input !== serialized) return fail(409, 'This idempotency key is already in use.');
        return existing.result;
      }
      const result = structuredClone(run(input));
      completed.set(scope, { route: url.pathname, input: serialized, result });
      return result;
    }
    if (area === 'notifications') {
      requireRole('NGO', 'VOLUNTEER');
      if (method === 'GET' && !resource) {
        return notifications.filter((entry) => entry.recipient === role).reverse().map(({ recipient: _recipient, ...entry }) => entry);
      }
      if (method === 'POST' && entityId === 'read') {
        const entry = notifications.find((item) => item.id === resource && item.recipient === role) ?? fail(404, 'Notification not found.');
        entry.read = true;
        return { read: true };
      }
    }
    if (method === 'GET' && area === 'inventory') {
      requireRole('ADMIN', 'VOLUNTEER');
      if (resource === 'locations') return locations.map(({ locationId, locationName }) => ({
        locationId, locationName, verified: [...batches.values()].filter((b) => b.locationId === locationId).flatMap((b) => b.verification ?? []),
      }));
      return stockRows();
    }
    if (area === 'volunteers') {
      requireRole('ADMIN', 'VOLUNTEER');
      if (method === 'GET' && resource === 'me') return { name: 'Demo volunteer', role };
      if (method === 'GET' && resource === 'tasks') return { batches: [...batches.values()], deliveries: [...deliveries.values()] };
      if (method === 'GET' && resource === 'pending-donations') return activeDonations().filter((record) =>
        record.status === 'PENDING_COLLECTION' && !record.batchId && (!url.searchParams.has('locationId') || url.searchParams.get('locationId') === record.locationId),
      );
      if (method === 'GET' && resource === 'donations') {
        const donation = activeDonations().find((record) => record.donationId === entityId) ?? fail(404, 'Donation not found.');
        if (action === 'photo') {
          const photo = donations.photos.get(donation.donationId) ?? fail(404, 'Photo not found.');
          res.setHeader('Content-Type', 'image/jpeg');
          res.setHeader('Cache-Control', 'no-store');
          res.end(photo);
          return;
        }
        return donation;
      }
    }
    if (area === 'collection-batches' && method === 'POST') {
      requireRole('ADMIN', 'VOLUNTEER');
      if (!resource) {
        const { locationId, donationIds } = z.object({ locationId: id, donationIds: z.array(id).min(1).max(100) }).parse(await ctx.json());
        if (new Set(donationIds).size !== donationIds.length) return fail(400, 'Select each donation once.');
        const selected = donationIds.map((id) => donations.records.get(id));
        if (selected.some((record) => !record || record.locationId !== locationId || record.batchId || record.status !== 'PENDING_COLLECTION')) {
          return fail(409, 'All selected donations must be unassigned and at the same location.');
        }
        const batch: Batch = {
          id: randomUUID(), locationId, donationIds, assigned: false, status: 'CREATED',
          donations: selected.map((record) => ({ donationId: record!.donationId, declaredItems: record!.declaredItems })),
        };
        for (const donation of selected) donation!.batchId = batch.id;
        batches.set(batch.id, batch);
        recordAudit('BATCH_CREATED', batch.id);
        return batch;
      }
      const batch = batches.get(resource) ?? fail(404, 'Batch not found.');
      if (entityId === 'assign' && batch.status === 'CREATED' && !batch.assigned) {
        batch.assigned = true;
        recordAudit('BATCH_ASSIGNED', batch.id);
        return batch;
      }
      if (entityId === 'collect' && batch.status === 'CREATED' && batch.assigned) {
        batch.status = 'COLLECTED';
        for (const donationId of batch.donationIds) donations.records.get(donationId)!.status = 'COLLECTED';
        recordAudit('BATCH_COLLECTED', batch.id);
        return batch;
      }
      if (entityId === 'verify') return once((input) => verificationInput.parse(input), ({ donations: inspections }) => {
        if (batch.status !== 'COLLECTED') return fail(409, 'Collect the batch before verifying it.');
        const submitted = new Map(inspections.map((row) => [row.donationId, row.items]));
        if (submitted.size !== inspections.length || inspections.length !== batch.donations.length) return fail(400, 'Verify each donation in the batch once.');
        for (const donation of batch.donations) {
          const items = submitted.get(donation.donationId);
          if (!items || items.length !== donation.declaredItems.length || new Set(items.map((row) => row.category)).size !== items.length ||
            items.some((row) => row.quantity + row.rejected !== donation.declaredItems.find((item) => item.category === row.category)?.quantity || (row.rejected > 0 && !row.reason))) {
            return fail(400, 'Account for all declared items and give a reason for rejected quantities.');
          }
        }
        batch.status = 'VERIFIED';
        batch.verification = inspections.flatMap((row) => row.items);
        const verifiedAt = new Date().toISOString();
        for (const { donationId, items } of inspections) {
          for (const row of items) stock(row.category).available += row.quantity;
          const donation = donations.records.get(donationId)!;
          const fullyAccepted = items.every((row) => row.rejected === 0);
          const fullyRejected = items.every((row) => row.quantity === 0);
          donation.status = fullyAccepted ? 'VERIFIED' : fullyRejected ? 'REJECTED' : 'PARTIALLY_VERIFIED';
          donation.verifiedAt = verifiedAt;
          donation.verificationNote = 'Physically verified as part of a collection batch.';
        }
        recordAudit('BATCH_VERIFIED', batch.id);
        return batch;
      });
      return fail(409, 'This batch is not ready for that action.');
    }
    if (area === 'ngos') {
      requireRole('NGO');
      if (method === 'GET' && resource === 'me') return { ngoId: demoNgoId, name: 'Demo NGO' };
      if (method === 'GET' && resource === 'inventory') return stockRows().map(({ category, available }) => ({ category, available }));
      if (method === 'GET' && resource === 'deliveries') return [...deliveries.values()];
      if (resource === 'requests') {
        if (method === 'POST' && !entityId) {
          const input = z.object({
            requestedItems: z.array(z.object({ category: requestCategory, quantity: z.number().int().positive() })).min(1).max(requestCategories.length),
            urgent: z.boolean().default(false), notes: z.string().max(500).optional(),
          }).refine(({ requestedItems }) => new Set(requestedItems.map((row) => row.category)).size === requestedItems.length, 'Use each category once.').parse(await ctx.json());
          for (const row of input.requestedItems) {
            if (row.quantity > stock(stockName(row.category)).available) return fail(409, 'There is insufficient verified stock for ' + row.category.toLowerCase().replaceAll('_', ' ') + '.');
          }
          const request: RequestRecord = { ...input, requestId: 'REQ-' + randomUUID(), ngoId: demoNgoId, status: 'PENDING', requestedAt: new Date().toISOString() };
          requests.set(request.requestId, request);
          recordAudit('NGO_REQUEST_CREATED', request.requestId);
          res.statusCode = 201;
          return request;
        }
        if (method === 'GET' && !entityId) {
          const limit = z.coerce.number().int().min(1).max(100).parse(url.searchParams.get('limit') ?? 20);
          const offset = z.coerce.number().int().nonnegative().parse(url.searchParams.get('nextToken') ?? 0);
          const list = [...requests.values()].reverse();
          res.end(JSON.stringify({ data: list.slice(offset, offset + limit), meta: { limit, nextToken: offset + limit < list.length ? String(offset + limit) : undefined } }));
          return;
        }
        const request = requests.get(entityId) ?? fail(404, 'Request not found.');
        if (method === 'GET' && !action) return request;
        if (method === 'POST' && action === 'cancel') {
          if (request.status !== 'PENDING') return fail(409, 'Only pending requests can be cancelled.');
          request.status = 'CANCELLED';
          request.cancelledAt = new Date().toISOString();
          recordAudit('NGO_REQUEST_CANCELLED', request.requestId);
          return request;
        }
      }
    }
    if (area === 'admin') {
      requireRole('ADMIN');
      if (method === 'GET' && resource === 'dashboard') return {
        donations: activeDonations(), batches: [...batches.values()], requests: [...requests.values()],
        inventory: stockRows(), locations, deliveries: [...deliveries.values()], audits: [...audits].reverse(),
        volunteers: [directory.VOLUNTEER], ngos: [directory.NGO],
      };
      if (method === 'PATCH' && (resource === 'volunteers' || resource === 'ngos') && entityId === 'demo') {
        const { active } = z.object({ active: z.boolean() }).parse(await ctx.json());
        const account = directory[resource === 'volunteers' ? 'VOLUNTEER' : 'NGO'];
        account.active = active;
        recordAudit(active ? 'ACCOUNT_RESUMED' : 'ACCOUNT_PAUSED', account.name);
        return account;
      }
      if (method === 'PATCH' && resource === 'locations') {
        const { active } = z.object({ active: z.boolean() }).parse(await ctx.json());
        const location = locations.find((row) => row.locationId === entityId) ?? fail(404, 'Drop point not found.');
        location.active = active;
        recordAudit(active ? 'LOCATION_ENABLED' : 'LOCATION_PAUSED', location.locationId);
        return location;
      }
      if (method === 'PATCH' && resource === 'inventory') {
        const name = stockCategory.parse(entityId);
        const { delta, reason } = z.object({ delta: z.number().int().min(-5000).max(5000), reason: z.string().trim().min(1).max(200) }).parse(await ctx.json());
        const row = stock(name);
        if (row.available + delta < 0) return fail(409, 'Available inventory cannot go below zero.');
        row.available += delta;
        recordAudit('STOCK_ADJUSTED: ' + reason, name);
        return row;
      }
      if (method === 'POST' && resource === 'requests') {
        const request = requests.get(entityId) ?? fail(404, 'Request not found.');
        if (action === 'reject') {
          if (request.status !== 'PENDING') return fail(409, 'This request has already been reviewed.');
          request.status = 'REJECTED';
          recordAudit('NGO_REQUEST_REJECTED', request.requestId);
          notify('NGO', 'Stock request ' + request.requestId + ' was rejected.');
          return request;
        }
        if (action === 'approve') return once((input) => z.object({ quantities: z.array(z.number().int().nonnegative()) }).parse(input), ({ quantities }) => {
          if (request.status !== 'PENDING') return fail(409, 'This request has already been reviewed.');
          if (quantities.length !== request.requestedItems.length || !quantities.some(Boolean)) return fail(400, 'Approve at least one item.');
          const approved = request.requestedItems.map((row, index) => {
            const category = stockName(row.category);
            const quantity = quantities[index];
            if (quantity > row.quantity || quantity > stock(category).available) return fail(409, 'Approval exceeds requested or available stock.');
            return { category, quantity };
          });
          request.approvedItems = approved.filter((row) => row.quantity > 0);
          request.status = approved.every((row, index) => row.quantity === request.requestedItems[index].quantity) ? 'APPROVED' : 'PARTIALLY_APPROVED';
          move(request.approvedItems, 'available', 'reserved');
          recordAudit('NGO_REQUEST_APPROVED', request.requestId);
          notify('NGO', 'Stock request ' + request.requestId + (request.status === 'APPROVED' ? ' was approved.' : ' was partially approved.'));
          return request;
        });
      }
      if (method === 'POST' && resource === 'deliveries') {
        const { requestId } = z.object({ requestId: id }).parse(await ctx.json());
        const request = requests.get(requestId) ?? fail(404, 'Request not found.');
        if (!request.approvedItems || [...deliveries.values()].some((entry) => entry.requestId === requestId)) return fail(409, 'The request is not ready for assignment.');
        const delivery: Delivery = { id: randomUUID(), requestId, items: request.approvedItems, status: 'ASSIGNED' };
        deliveries.set(delivery.id, delivery);
        recordAudit('DELIVERY_ASSIGNED', delivery.id);
        notify('VOLUNTEER', 'A delivery is ready for pickup.');
        return delivery;
      }
    }
    if (area === 'deliveries' && method === 'POST') {
      if (entityId === 'confirm') requireRole('NGO');
      else requireRole('ADMIN', 'VOLUNTEER');
      const delivery = deliveries.get(resource) ?? fail(404, 'Delivery not found.');
      if (entityId === 'confirm') {
        return once((input) => z.object({ quantities: z.array(z.number().int().nonnegative()), discrepancy: z.string().trim().max(500).optional() }).parse(input), ({ quantities, discrepancy }) => {
          if (delivery.status !== 'IN_TRANSIT') return fail(409, 'The delivery is not in transit.');
          if (quantities.length !== delivery.items.length || quantities.some((quantity, index) => quantity > delivery.items[index].quantity)) return fail(400, 'Received quantities must be within the dispatched quantities.');
          const short = quantities.some((quantity, index) => quantity < delivery.items[index].quantity);
          if (short && !discrepancy) return fail(400, 'Describe any missing items.');
          delivery.received = delivery.items.map((row, index) => ({ category: row.category, quantity: quantities[index] }));
          for (const [index, row] of delivery.items.entries()) {
            stock(row.category).inTransit -= row.quantity;
            stock(row.category).delivered += quantities[index];
            stock(row.category).missing += row.quantity - quantities[index];
          }
          delivery.status = 'DELIVERED';
          if (discrepancy) delivery.discrepancy = discrepancy;
          requests.get(delivery.requestId)!.status = 'COMPLETED';
          recordAudit('DELIVERY_CONFIRMED', delivery.id);
          return delivery;
        });
      }
      if (entityId === 'pickup' && delivery.status === 'ASSIGNED') {
        delivery.status = 'PICKED_UP';
        move(delivery.items, 'reserved', 'pickedUp');
        recordAudit('DELIVERY_PICKED_UP', delivery.id);
        return delivery;
      }
      if (entityId === 'dispatch' && delivery.status === 'PICKED_UP') {
        delivery.status = 'IN_TRANSIT';
        move(delivery.items, 'pickedUp', 'inTransit');
        recordAudit('DELIVERY_DISPATCHED', delivery.id);
        notify('NGO', 'A delivery for request ' + delivery.requestId + ' is in transit.');
        return delivery;
      }
      return fail(409, 'This delivery is not ready for that action.');
    }
  };
}
