import assert from 'node:assert/strict';
import sharp from 'sharp';
import { randomUUID } from 'node:crypto';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';

process.env.VITE_ENABLE_DEMO_AUTH = 'true';
process.env.DAANLOOP_LOCAL_DB = ':memory:';
const frontend = fileURLToPath(new URL('../../frontend/', import.meta.url));
process.chdir(frontend);
const server = await createServer({
  root: frontend,
  server: { host: '127.0.0.1', port: 0, watch: null, ws: false },
  optimizeDeps: { noDiscovery: true, include: [] },
});

try {
  await server.listen();
  const address = server.httpServer.address();
  assert.equal(typeof address, 'object');
  await checkWorkflow('http://127.0.0.1:' + address.port);
} finally {
  await server.close();
}

async function checkWorkflow(base) {
  async function api(path, options = {}) {
    const response = await fetch(base + path, {
      method: options.method ?? (options.body ? 'POST' : 'GET'),
      headers: {
        ...(options.role ? { Authorization: 'Bearer local-demo-' + options.role } : {}),
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...options.headers,
      },
      body: options.body ? JSON.stringify(options.body) : options.raw,
    });
    const type = response.headers.get('content-type') ?? '';
    const body = type.includes('json') ? await response.json() : Buffer.from(await response.arrayBuffer());
    assert.equal(response.status, options.status ?? 200, JSON.stringify(body));
    return options.envelope ? body : body.data ?? body;
  }
  const roles = { role: 'admin' };
  const ngo = { role: 'ngo' };
  const volunteer = { role: 'volunteer' };
  const location = (await api('/v1/locations'))[0];
  assert.equal(location.locationId, 'LOC-01');
  assert.equal((await api('/v1/locations/resolve/qr_loc01_gh_main')).locationId, 'LOC-01');
  await api('/v1/locations/resolve/invalid', { status: 404 });
  await api('/v1/donations', { body: { qrReference: 'qr_loc01_gh_main', declaredItems: [{ category: 'blankets', quantity: 0 }] }, status: 400 });
  await api('/v1/admin/dashboard', { status: 401 });
  await api('/v1/admin/dashboard', { ...ngo, status: 403 });
  await api('/v1/admin/volunteers/demo', { ...roles, method: 'PATCH', body: { active: false } });
  await api('/v1/volunteers/tasks', { ...volunteer, status: 403 });
  await api('/v1/admin/volunteers/demo', { ...roles, method: 'PATCH', body: { active: true } });
  await api('/v1/admin/locations/LOC-02', { ...roles, method: 'PATCH', body: { active: false } });
  await api('/v1/locations/resolve/qr_loc02_bh_main', { status: 404 });
  assert.equal((await api('/v1/locations')).length, 2);

  const draft = await api('/v1/donations', {
    body: { qrReference: 'qr_loc01_gh_main', declaredItems: [{ category: 'blankets', quantity: 3 }] }, status: 201,
  });
  const path = '/v1/donations/' + draft.donationId;
  const access = { 'X-Donation-Draft': draft.draftSecret };
  const submitHeaders = { ...access, 'Idempotency-Key': randomUUID() };
  await api(path + '/submit', { method: 'POST', headers: submitHeaders, status: 400 });
  const bytes = await sharp({ create: { width: 30, height: 20, channels: 3, background: 'green' } }).withExif({ IFD0: { ImageDescription: 'private metadata' } }).jpeg().toBuffer();
  await api(path + '/photo-upload', { body: { contentType: 'image/jpeg', contentLength: bytes.length }, status: 404 });
  let upload = await api(path + '/photo-upload', { headers: access, body: { contentType: 'image/jpeg', contentLength: bytes.length } });
  await api(upload.uploadUrl, { method: 'PUT', raw: Buffer.alloc(bytes.length), headers: { 'Content-Type': 'image/jpeg' }, status: 422 });
  upload = await api(path + '/photo-upload', { headers: access, body: { contentType: 'image/jpeg', contentLength: bytes.length } });
  await api(upload.uploadUrl, { method: 'PUT', raw: bytes, headers: { 'Content-Type': 'image/jpeg' } });
  await api(upload.uploadUrl, { method: 'PUT', raw: bytes, headers: { 'Content-Type': 'image/jpeg' }, status: 403 });
  const receipt = await api(path + '/submit', { method: 'POST', headers: submitHeaders });
  await api(path + '/submit', { method: 'POST', headers: submitHeaders, status: 409 });
  const credentials = { donationId: receipt.donationId, trackingToken: receipt.trackingToken };
  assert.equal((await api('/v1/donations/track', { body: credentials })).status, 'PENDING_COLLECTION');
  await api('/v1/donations/track', { body: { ...credentials, trackingToken: 'bad' }, status: 404 });
  const pending = await api('/v1/volunteers/pending-donations', volunteer);
  assert.ok(pending.some((row) => row.donationId === receipt.donationId));
  assert.ok((await api('/v1/notifications', volunteer)).some((entry) => entry.eventType === 'DONATION_SUBMITTED' && entry.relatedEntityId === receipt.donationId));
  const photoPath = '/v1/volunteers/donations/' + receipt.donationId + '/photo';
  await api(photoPath, { ...ngo, status: 403 });
  const photo = await api(photoPath, volunteer);
  assert.ok(!photo.includes(Buffer.from('private metadata')));
  assert.equal(photo[0], 0xff);
  const getAvailable = async () => (await api('/v1/ngos/inventory', ngo)).find((row) => row.category === 'blankets').available;
  const initial = await getAvailable();
  const collectionInput = { locationId: location.locationId, donationIds: [receipt.donationId] };
  const cancelledBatch = await api('/v1/collection-batches', { ...volunteer, body: collectionInput });
  const cancelledPath = '/v1/collection-batches/' + cancelledBatch.id;
  await api(cancelledPath + '/cancel', { ...volunteer, method: 'POST', status: 403 });
  await api(cancelledPath + '/assign', { ...volunteer, method: 'POST' });
  assert.ok((await api('/v1/notifications', volunteer)).some((entry) => entry.eventType === 'BATCH_ASSIGNED' && entry.relatedEntityId === cancelledBatch.id));
  assert.equal((await api(cancelledPath + '/cancel', { ...roles, method: 'POST' })).status, 'CANCELLED');
  await api(cancelledPath + '/cancel', { ...roles, method: 'POST', status: 409 });
  assert.ok((await api('/v1/volunteers/pending-donations', volunteer)).some((row) => row.donationId === receipt.donationId));
  assert.ok((await api('/v1/notifications', volunteer)).some((entry) => entry.eventType === 'BATCH_CANCELLED' && entry.relatedEntityId === cancelledBatch.id));
  assert.equal(await getAvailable(), initial);
  const batch = await api('/v1/collection-batches', { ...volunteer, body: collectionInput });
  const batchPath = '/v1/collection-batches/' + batch.id;
  await api(batchPath + '/assign', { ...volunteer, method: 'POST' });
  await api(batchPath + '/collect', { ...volunteer, method: 'POST' });
  await api(batchPath + '/cancel', { ...roles, method: 'POST', status: 409 });
  assert.equal(await getAvailable(), initial);
  const verification = { ...volunteer, body: { donations: [{ donationId: receipt.donationId, items: [{ category: 'blankets', quantity: 2, rejected: 1, reason: 'damaged' }] }] }, headers: { 'Idempotency-Key': randomUUID() } };
  await Promise.all([api(batchPath + '/verify', verification), api(batchPath + '/verify', verification)]);
  assert.equal(await getAvailable(), initial + 2);
  assert.ok((await api('/v1/notifications', roles)).some((entry) => entry.eventType === 'BATCH_VERIFIED' && entry.relatedEntityId === batch.id));
  assert.equal((await api('/v1/donations/track', { body: credentials })).status, 'PARTIALLY_VERIFIED');
  await api(batchPath + '/cancel', { ...roles, method: 'POST', status: 409 });
  const requestBody = { requestedItems: [{ category: 'BLANKETS', quantity: 2 }] };
  const created = await api('/v1/ngos/requests', { ...ngo, body: requestBody, status: 201 });
  const candidate = await api('/v1/ngos/requests', { ...ngo, body: requestBody, status: 201 });
  const approve = await api('/v1/admin/requests/' + created.requestId + '/approve', { ...roles, body: { quantities: [1] }, headers: { 'Idempotency-Key': randomUUID() } });
  assert.equal(approve.status, 'PARTIALLY_APPROVED');
  assert.equal(await getAvailable(), initial + 1);
  await api('/v1/ngos/requests/' + candidate.requestId + '/cancel', { ...ngo, method: 'POST' });
  assert.ok((await api('/v1/ngos/requests?limit=1', { ...ngo, envelope: true })).meta.nextToken);
  const delivery = await api('/v1/admin/deliveries', { ...roles, body: { requestId: created.requestId } });
  const deliveryPath = '/v1/deliveries/' + delivery.id;
  await api(deliveryPath + '/pickup', { ...volunteer, method: 'POST' });
  await api(deliveryPath + '/dispatch', { ...volunteer, method: 'POST' });
  const notifications = await api('/v1/notifications', ngo);
  const dispatchNotice = notifications.find((entry) => entry.message.includes('dispatched'));
  assert.ok(dispatchNotice && !dispatchNotice.read);
  await api('/v1/notifications/' + dispatchNotice.id + '/read', { ...volunteer, method: 'POST', status: 404 });
  await api('/v1/notifications/' + dispatchNotice.id + '/read', { ...ngo, method: 'POST' });
  assert.ok((await api('/v1/notifications', ngo)).find((entry) => entry.id === dispatchNotice.id).read);
  const confirm = { ...ngo, body: { quantities: [0], discrepancy: 'Missing item' }, headers: { 'Idempotency-Key': randomUUID() } };
  await Promise.all([api(deliveryPath + '/confirm', confirm), api(deliveryPath + '/confirm', confirm)]);
  assert.equal((await api('/v1/ngos/requests/' + created.requestId, ngo)).status, 'COMPLETED');
  const dashboard = await api('/v1/admin/dashboard', roles);
  assert.ok(dashboard.audits.some((entry) => entry.action === 'BATCH_CANCELLED' && entry.subject === cancelledBatch.id));
  assert.equal(dashboard.deliveries.find((row) => row.id === delivery.id).discrepancy, 'Missing item');
  const counts = dashboard.inventory.find((row) => row.category === 'blankets');
  assert.deepEqual(
    { available: counts.available - initial, reserved: counts.reserved, pickedUp: counts.pickedUp, inTransit: counts.inTransit, delivered: counts.delivered, missing: counts.missing },
    { available: 1, reserved: 0, pickedUp: 0, inTransit: 0, delivered: 0, missing: 1 },
  );
  const password = 'LocalTest#Password123';
  const registration = {
    role: 'VOLUNTEER',
    name: 'New Volunteer',
    email: 'new-volunteer@example.test',
    phone: '+91 98765 43210',
    affiliation: 'Campus CSE',
    campusId: '2428CSE1292',
    preferredLocation: 'LOC-01',
    availability: 'Evenings',
    password,
    message: 'I can help.',
  };
  const ngoRegistration = {
    ...registration,
    role: 'NGO',
    email: 'ngo-application@example.test',
    affiliation: 'Winter Aid',
    registrationNumber: '80G-2026-01',
    address: 'Sector 62, Noida',
  };
  assert.deepEqual(await api('/v1/registration-requests', { body: registration, status: 202 }), { submitted: true });
  await api('/v1/registration-requests', { body: { ...registration, email: registration.email.toUpperCase() }, status: 202 });
  await api('/v1/registration-requests', { body: ngoRegistration, status: 202 });
  await api('/v1/registration-requests', { body: { ...registration, role: 'ADMIN' }, status: 400 });
  await api('/v1/registration-requests', { body: { ...registration, password: 'short' }, status: 400 });
  await api('/v1/admin/registration-requests', { status: 401 });
  await api('/v1/admin/registration-requests', { ...volunteer, status: 403 });
  const registrations = await api('/v1/admin/registration-requests', roles);
  assert.equal(registrations.length, 2);
  const dashboardWithRegs = await api('/v1/admin/dashboard', roles);
  assert.equal(dashboardWithRegs.registrations.length, 2);
  const volunteerRegistration = registrations.find((row) => row.role === 'VOLUNTEER');
  const ngoRequest = registrations.find((row) => row.role === 'NGO');
  assert.equal(volunteerRegistration.passwordConfigured, true);
  assert.equal('password' in volunteerRegistration, false);
  const approveRegistration = '/v1/admin/registration-requests/' + volunteerRegistration.requestId + '/approve';
  // Pending applicant cannot sign in before admin approves, even with their own chosen password.
  await api('/v1/auth/login', { body: { email: registration.email, password }, status: 401 });
  await api(approveRegistration, { ...ngo, method: 'POST', status: 403 });
  // Admin approves with one click — no password needed because the applicant already configured it.
  const approvedRegistration = await api(approveRegistration, { ...roles, method: 'POST' });
  assert.equal(approvedRegistration.status, 'APPROVED');
  assert.equal((await api(approveRegistration, { ...roles, method: 'POST' })).accountId, approvedRegistration.accountId);
  // Once approved, applicant signs in with the password they entered during signup.
  assert.equal((await api('/v1/auth/login', { body: { email: registration.email, password } })).role, 'VOLUNTEER');
  const rejectedRegistration = await api('/v1/admin/registration-requests/' + ngoRequest.requestId + '/reject', { ...roles, method: 'POST' });
  assert.equal(rejectedRegistration.status, 'REJECTED');
  await api('/v1/auth/login', { body: { email: ngoRegistration.email, password }, status: 401 });
  await api('/v1/admin/registration-requests/' + ngoRequest.requestId + '/approve', { ...roles, method: 'POST', status: 409 });
  console.log('Registration workflow passed: applicant password staging, duplicate handling, role restrictions, approval, rejection and sign-in.');
  console.log('Local API smoke passed: donor, sanitized photo, tracking, role access, idempotency, inventory, request approval and receipt.');
}
