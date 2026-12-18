import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { DatabaseSync } from 'node:sqlite';
import sharp from 'sharp';

const backend = fileURLToPath(new URL('../', import.meta.url));
const directory = await mkdtemp(join(tmpdir(), 'blanket-run-test-'));
const database = join(directory, 'test.sqlite');
let child, origin;

async function start() {
  child = spawn(process.execPath, ['--import', 'tsx', 'src/local/server.ts'], {
    cwd: backend,
    env: { ...process.env, DAANLOOP_LOCAL_DB: database, DAANLOOP_LOCAL_DEMO: 'true', DAANLOOP_LOCAL_PORT: '0' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  origin = await new Promise((resolve, reject) => {
    let output = '';
    const timeout = setTimeout(() => reject(new Error('Local backend failed to start.')), 10_000);
    child.stdout.on('data', (chunk) => {
      output += chunk;
      const match = output.match(/http:\/\/127\.0\.0\.1:\d+/);
      if (match) { clearTimeout(timeout); resolve(match[0]); }
    });
    child.once('exit', (code) => { clearTimeout(timeout); reject(new Error('Backend exited: ' + code)); });
  });
}
async function stop() {
  if (!child || child.exitCode !== null) return;
  child.kill('SIGTERM');
  await Promise.race([once(child, 'exit'), delay(5000).then(() => { if (child.exitCode === null) child.kill('SIGKILL'); })]);
}
async function api(path, { method = 'GET', token, body, headers = {}, raw, status = 200 } = {}) {
  const response = await fetch(origin + '/v1' + path, {
    method, headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body === undefined ? raw : JSON.stringify(body),
  });
  const data = response.headers.get('content-type')?.includes('json') ? await response.json() : Buffer.from(await response.arrayBuffer());
  assert.equal(response.status, status, JSON.stringify(data));
  return data.data ?? data;
}
const admin = 'local-demo-admin';
const volunteer = 'local-demo-volunteer';
const ngo = 'local-demo-ngo';
const password = 'test-password-1234';
const action = (path, token, body, status, key) => api(path, {
  method: 'POST', body, token, status, ...(key ? { headers: { 'Idempotency-Key': key } } : {}),
});
try {
  await start();
  assert.equal((await api('/health')).storage, 'sqlite');
  const secondNgo = await action('/admin/ngos', admin, { name: 'Second NGO', email: 'ngo2@example.test', password }, 201);
  const secondVolunteer = await action('/admin/volunteers', admin, { name: 'Second volunteer', email: 'vol2@example.test', password }, 201);
  const login = await action('/auth/login', undefined, { email: secondNgo.email, password }, 200);
  const volunteerLogin = await action('/auth/login', undefined, { email: secondVolunteer.email, password }, 200);
  await action('/auth/login', undefined, { email: secondNgo.email, password: 'bad' }, 401);
  await api('/admin/dashboard', { token: login.accessToken, status: 403 });

  const draft = await action('/donations', undefined, { qrReference: 'qr_loc01_gh_main', declaredItems: [{ category: 'blankets', quantity: 5 }] }, 201);
  const path = '/donations/' + draft.donationId;
  const photo = await sharp({ create: { width: 12, height: 12, channels: 3, background: 'red' } }).withExif({ IFD0: { ImageDescription: 'private metadata' } }).jpeg().toBuffer();
  const draftHeaders = { 'X-Donation-Draft': draft.draftSecret };
  const grant = await api(path + '/photo-upload', { method: 'POST', headers: draftHeaders, body: { contentType: 'image/jpeg', contentLength: photo.length } });
  await api(grant.uploadUrl.slice(3), { method: 'PUT', raw: photo, headers: { 'Content-Type': 'image/jpeg' } });
  await stop();
  await start();
  const submissionKey = randomUUID();
  const receipt = await api(path + '/submit', { method: 'POST', headers: { ...draftHeaders, 'Idempotency-Key': submissionKey } });
  const credentials = { donationId: receipt.donationId, trackingToken: receipt.trackingToken };
  await stop();
  await start();
  assert.equal((await action('/donations/track', undefined, credentials)).status, 'PENDING_COLLECTION');
  const sanitized = await api('/volunteers/donations/' + receipt.donationId + '/photo', { token: volunteer });
  assert.ok(!sanitized.includes(Buffer.from('private metadata')));
  await api(path + '/submit', { method: 'POST', headers: { ...draftHeaders, 'Idempotency-Key': submissionKey }, status: 409 });

  const batch = await action('/collection-batches', volunteer, { locationId: 'LOC-01', donationIds: [draft.donationId] });
  await action('/collection-batches/' + batch.id + '/assign', admin, { volunteerId: secondVolunteer.id });
  await action('/collection-batches/' + batch.id + '/collect', volunteer, undefined, 403);
  await action('/collection-batches/' + batch.id + '/collect', volunteerLogin.accessToken);
  const verification = { donations: [{ donationId: draft.donationId, items: [{ category: 'blankets', quantity: 4, rejected: 1, reason: 'Damaged' }] }] };
  const verifyKey = randomUUID();
  await action('/collection-batches/' + batch.id + '/verify', volunteerLogin.accessToken, verification, 200, verifyKey);
  await stop();
  await start();
  await action('/collection-batches/' + batch.id + '/verify', volunteerLogin.accessToken, verification, 200, verifyKey);
  assert.equal((await api('/ngos/inventory', { token: ngo })).find((row) => row.category === 'blankets').available, 4);
  const requestA = await action('/ngos/requests', ngo, { requestedItems: [{ category: 'BLANKETS', quantity: 4 }] }, 201);
  const requestB = await action('/ngos/requests', login.accessToken, { requestedItems: [{ category: 'BLANKETS', quantity: 4 }] }, 201);
  await api('/ngos/requests/' + requestA.requestId, { token: login.accessToken, status: 404 });
  const approveA = randomUUID();
  await action('/admin/requests/' + requestA.requestId + '/approve', admin, { quantities: [4] }, 200, approveA);
  await action('/admin/requests/' + requestB.requestId + '/approve', admin, { quantities: [4] }, 409, randomUUID());
  await action('/ngos/requests/' + requestA.requestId + '/cancel', ngo);
  assert.equal((await api('/ngos/inventory', { token: ngo })).find((row) => row.category === 'blankets').available, 4);
  await action('/admin/requests/' + requestB.requestId + '/approve', admin, { quantities: [3] }, 200, randomUUID());
  const delivery = await action('/admin/deliveries', admin, { requestId: requestB.requestId, volunteerId: secondVolunteer.id });
  await action('/deliveries/' + delivery.id + '/pickup', volunteer, undefined, 403);
  await action('/volunteers/deliveries/' + delivery.id + '/pickup', volunteerLogin.accessToken);
  await action('/volunteers/deliveries/' + delivery.id + '/dispatch', volunteerLogin.accessToken);
  await action('/ngos/deliveries/' + delivery.id + '/confirm', ngo, { quantities: [3] }, 404, randomUUID());
  await action('/ngos/deliveries/' + delivery.id + '/confirm', login.accessToken, { quantities: [2], discrepancy: 'One missing' }, 200, randomUUID());
  await stop();
  await start();
  const dash = await api('/admin/dashboard', { token: admin });
  const counts = dash.inventory.find((row) => row.category === 'blankets');
  assert.deepEqual([counts.available, counts.reserved, counts.pickedUp, counts.inTransit, counts.delivered, counts.missing], [1, 0, 0, 0, 2, 1]);
  assert.equal(dash.inventoryByLocation.find((row) => row.locationId === 'LOC-01' && row.category === 'blankets').available, 1);
  assert.equal((await api('/ngos/requests/' + requestB.requestId, { token: login.accessToken })).status, 'COMPLETED');
  assert.ok(dash.audits.some((row) => row.action === 'DONATION_SUBMITTED'));
  await api('/admin/locations/LOC-01', { method: 'PATCH', token: admin, body: { storageNote: 'Campus storage room, shelf A' } });
  const rotated = await api('/admin/locations/LOC-01/rotate-qr', { method: 'PATCH', token: admin });
  await api('/locations/resolve/qr_loc01_gh_main', { status: 404 });
  assert.equal((await api('/locations/resolve/' + rotated.qrReference)).locationId, 'LOC-01');
  assert.equal((await api('/admin/dashboard', { token: admin })).locations[0].storageNote, 'Campus storage room, shelf A');
  const db = new DatabaseSync(database, { readOnly: true });
  const stored = db.prepare('SELECT value FROM TrackingTokens WHERE id = ?').get(draft.donationId).value;
  assert.ok(!Buffer.from(stored).includes(Buffer.from(receipt.trackingToken)));
  db.close();
  console.log('Persistent workflow passed: database restart, role isolation, assigned volunteers, stock release, receipts and token hashing.');
} finally {
  await stop();
  await rm(directory, { recursive: true, force: true });
}
