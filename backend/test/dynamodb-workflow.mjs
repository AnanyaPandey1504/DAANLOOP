import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { randomUUID, createHash } from 'node:crypto';
import { DynamoDBClient, CreateTableCommand, DeleteTableCommand } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, PutCommand, GetCommand, QueryCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';

const require = createRequire(import.meta.url);
const endpoint = process.env.DYNAMODB_ENDPOINT;
if (!endpoint || !['127.0.0.1', 'localhost', '[::1]'].includes(new URL(endpoint).hostname)) {
  throw new Error('Set DYNAMODB_ENDPOINT to a running localhost DynamoDB Local instance.');
}
delete process.env.EVENT_BUS_NAME;
process.env.AWS_REGION = 'ap-south-1';
const client = new DynamoDBClient({ endpoint, region: 'ap-south-1', credentials: { accessKeyId: 'local', secretAccessKey: 'local' } });
const document = DynamoDBDocumentClient.from(client, { marshallOptions: { removeUndefinedValues: true } });
const { tables } = JSON.parse(await readFile(new URL('../../infrastructure/table-schemas.json', import.meta.url), 'utf8'));
const prefix = 'blanket-test-' + randomUUID().slice(0, 8);
const created = [];
const keySchema = (partitionKey, sortKey) => [
  { AttributeName: partitionKey, KeyType: 'HASH' },
  ...(sortKey ? [{ AttributeName: sortKey, KeyType: 'RANGE' }] : []),
];
try {
  for (const table of tables) {
    const name = prefix + '-' + table.name;
    process.env[table.environment] = name;
    const keys = new Set([table.partitionKey, table.sortKey, ...table.indexes.flatMap((index) => [index.partitionKey, index.sortKey])].filter(Boolean));
    await client.send(new CreateTableCommand({
      TableName: name, BillingMode: 'PAY_PER_REQUEST',
      KeySchema: keySchema(table.partitionKey, table.sortKey),
      AttributeDefinitions: [...keys].map((AttributeName) => ({ AttributeName, AttributeType: 'S' })),
      ...(table.indexes.length ? { GlobalSecondaryIndexes: table.indexes.map((index) => ({
        IndexName: index.name, KeySchema: keySchema(index.partitionKey, index.sortKey), Projection: { ProjectionType: 'ALL' },
      })) } : {}),
    }));
    created.push(name);
  }

  const { DonationRepository } = require('../dist/modules/donations/donation.repository');
  const { buildAuditLogItem } = require('../dist/shared/audit');
  const { DynamoDBCollectionRepository } = require('../dist/repositories/dynamodbCollectionRepository');
  const { CollectionService } = require('../dist/services/collectionService');
  const { NgoRequestsService } = require('../dist/modules/ngo-requests/ngo-requests.service');
  const { NgoRequestsRepository } = require('../dist/modules/ngo-requests/ngo-requests.repository');
  const { RealInventoryReadService } = require('../dist/modules/inventory/dynamodb-inventory-read.service');
  const { approveAtomically } = require('../dist/modules/admin-requests/atomic-approval');
  const { DeliveriesService } = require('../dist/modules/deliveries/deliveries.service');
  const { DeliveriesRepository } = require('../dist/modules/deliveries/deliveries.repository');
  const { transitionDelivery } = require('../dist/modules/deliveries/atomic-delivery');
  const { NotificationEventsService } = require('../dist/modules/notifications/notification-events.service');
  const { NotificationsRepository } = require('../dist/modules/notifications/notifications.repository');

  const location = { locationId: 'LOC-01', locationName: 'Girls Hostel', qrReference: 'qr_loc01_gh_main', active: true };
  await document.send(new PutCommand({ TableName: process.env.LOCATIONS_TABLE, Item: location }));
  const donations = new DonationRepository();
  assert.equal((await donations.resolveLocation(location.qrReference)).locationId, location.locationId);
  const now = new Date().toISOString();
  const id = 'D-A1B2C3D4';
  const draft = { donationId: id, locationId: location.locationId, locationName: location.locationName, status: 'DRAFT', declaredItems: [{ category: 'blankets', quantity: 5 }], ttl: Math.floor(Date.now() / 1000) + 7200, createdAt: now, draftSecretHash: 'test-draft-hash' };
  const audit = (action) => buildAuditLogItem({ entityType: 'DONATION', entityId: id, action, actorId: 'anonymous', actorRole: 'ANONYMOUS_DONOR' });
  await donations.create(draft, audit('DONATION_DRAFT_CREATED'));
  await donations.prepareUpload(draft, 'staging/' + id + '/fixture', 'image/jpeg', 100);
  const uploaded = await donations.get(id);
  const tokenHash = createHash('sha256').update('test-digest').digest('hex');
  await donations.submit(uploaded, 'donations/' + id + '/fixture.jpg', tokenHash, randomUUID(), now, audit('DONATION_SUBMITTED'));
  assert.equal(await donations.lookupToken(tokenHash, id), true);
  assert.equal(await donations.lookupToken(tokenHash, 'D-OTHER'), false);

  const collectionRepository = new DynamoDBCollectionRepository();
  const collection = new CollectionService(collectionRepository, collectionRepository);
  const collectionInput = { locationId: location.locationId, donationIds: [id] };
  const attempts = await Promise.allSettled([collection.createBatch(collectionInput), collection.createBatch(collectionInput)]);
  assert.equal(attempts.filter((result) => result.status === 'fulfilled').length, 1);
  const cancelledBatch = attempts.find((result) => result.status === 'fulfilled').value;
  await collection.assignBatch(cancelledBatch.batchId, { volunteerId: 'volunteer-1' });
  const adminActor = { actorId: 'admin-1', actorRole: 'ADMIN' };
  assert.equal((await collection.cancelBatch(cancelledBatch.batchId, adminActor)).status, 'CANCELLED');
  assert.equal((await donations.get(id)).collectionBatchId, undefined);
  assert.equal((await donations.get(id)).status, 'PENDING_COLLECTION');
  await assert.rejects(() => collection.cancelBatch(cancelledBatch.batchId, adminActor));
  const secondId = 'D-AAAABBBB';
  await document.send(new PutCommand({ TableName: process.env.DONATIONS_TABLE, Item: {
    donationId: secondId, locationId: location.locationId, locationName: location.locationName,
    status: 'PENDING_COLLECTION', statusSubmittedAt: 'PENDING_COLLECTION#' + now,
    declaredItems: [{ category: 'shirts', quantity: 1 }], createdAt: now,
  } }));
  const rollbackBatch = await collection.createBatch({ ...collectionInput, donationIds: [id, secondId] });
  const changeClaim = (claim) => document.send(new UpdateCommand({
    TableName: process.env.DONATIONS_TABLE, Key: { donationId: secondId },
    UpdateExpression: 'SET collectionBatchId = :claim', ExpressionAttributeValues: { ':claim': claim },
  }));
  await changeClaim('different-batch');
  await assert.rejects(() => collection.cancelBatch(rollbackBatch.batchId, adminActor));
  assert.equal((await donations.get(id)).collectionBatchId, rollbackBatch.batchId);
  assert.equal((await collectionRepository.getBatch(rollbackBatch.batchId)).status, 'CREATED');
  await changeClaim(rollbackBatch.batchId);
  assert.equal((await collection.cancelBatch(rollbackBatch.batchId, adminActor)).status, 'CANCELLED');
  assert.equal((await donations.get(secondId)).collectionBatchId, undefined);
  const auditRows = await document.send(new QueryCommand({ TableName: process.env.AUDIT_LOGS_TABLE,
    KeyConditionExpression: 'entityKey = :key', ExpressionAttributeValues: { ':key': 'COLLECTION_BATCH#' + rollbackBatch.batchId },
    ConsistentRead: true,
  }));
  assert.equal(auditRows.Items.filter((entry) => entry.action === 'BATCH_CANCELLED').length, 1);
  const batch = await collection.createBatch(collectionInput);
  await assert.rejects(() => collection.createBatch(collectionInput));
  await assert.rejects(() => collection.createBatch({ ...collectionInput, donationIds: [secondId, id] }));
  assert.equal((await donations.get(secondId)).collectionBatchId, undefined);
  await collection.assignBatch(batch.batchId, { volunteerId: 'volunteer-1' });
  await collection.collectBatch(batch.batchId, 'volunteer-1');
  await assert.rejects(() => collection.cancelBatch(batch.batchId, adminActor));
  assert.equal((await donations.get(id)).status, 'COLLECTED');
  const stock = new RealInventoryReadService();
  assert.equal(await stock.getAvailableStock('BLANKETS'), 0);
  const inspection = [{ donationId: id, items: [{ category: 'blankets', quantity: 4, rejected: 1, reason: 'Damaged' }] }];
  const verifyKey = randomUUID();
  await Promise.all([
    collection.verifyDonations(batch.batchId, 'volunteer-1', inspection, verifyKey),
    collection.verifyDonations(batch.batchId, 'volunteer-1', inspection, verifyKey),
  ]);
  await collection.verifyDonations(batch.batchId, 'volunteer-1', inspection, verifyKey);
  await assert.rejects(() => collection.verifyDonations(batch.batchId, 'volunteer-1', [{ donationId: id, items: [{ category: 'blankets', quantity: 3, rejected: 2, reason: 'Damaged' }] }], verifyKey));
  await assert.rejects(() => collection.cancelBatch(batch.batchId, adminActor));
  assert.equal(await stock.getAvailableStock('BLANKETS'), 4);
  assert.equal((await donations.get(id)).status, 'PARTIALLY_VERIFIED');

  const requestsRepository = new NgoRequestsRepository();
  const requests = new NgoRequestsService(requestsRepository, stock);
  const requestA = (await requests.createRequest('ngo-A', { requestedItems: [{ category: 'BLANKETS', quantity: 4 }] })).request;
  const requestB = (await requests.createRequest('ngo-B', { requestedItems: [{ category: 'BLANKETS', quantity: 4 }] })).request;
  const results = await Promise.allSettled([
    approveAtomically('admin-1', requestA.requestId, randomUUID(), { quantities: [3] }),
    approveAtomically('admin-1', requestB.requestId, randomUUID(), { quantities: [3] }),
  ]);
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
  const approved = results.find((result) => result.status === 'fulfilled').value;
  const loser = approved.requestId === requestA.requestId ? requestB : requestA;
  assert.equal((await requestsRepository.getRequestById(loser.requestId)).status, 'PENDING');
  assert.equal(await stock.getAvailableStock('BLANKETS'), 1);
  const deliveriesRepository = new DeliveriesRepository();
  const deliveryService = new DeliveriesService(deliveriesRepository, requestsRepository);
  const delivery = (await deliveryService.createDelivery('admin-1', approved.requestId)).delivery;
  await deliveryService.assignVolunteer('admin-1', delivery.deliveryId, 'volunteer-1');
  await transitionDelivery('pickup', 'volunteer-1', delivery.deliveryId);
  await transitionDelivery('dispatch', 'volunteer-1', delivery.deliveryId);
  await assert.rejects(() => transitionDelivery('confirm', loser.ngoId, delivery.deliveryId, { quantities: [2] }, randomUUID()));
  const key = randomUUID();
  const confirmed = await transitionDelivery('confirm', approved.ngoId, delivery.deliveryId, { quantities: [2], discrepancy: 'One missing' }, key);
  assert.equal(confirmed.status, 'DISCREPANCY');
  await transitionDelivery('confirm', approved.ngoId, delivery.deliveryId, { quantities: [2], discrepancy: 'One missing' }, key);
  for (const [status, expected] of [['AVAILABLE',1], ['RESERVED',0], ['PICKED_UP',0], ['IN_TRANSIT',0], ['DELIVERED',2], ['MISSING',1]]) {
    const row = await document.send(new GetCommand({ TableName: process.env.INVENTORY_TABLE_NAME, Key: { PK: location.locationId, SK: 'blankets#' + status } }));
    assert.equal(row.Item?.quantity, expected, status);
  }
  assert.equal((await requestsRepository.getRequestById(approved.requestId)).status, 'COMPLETED');
  const notificationRepo = new NotificationsRepository();
  const events = new NotificationEventsService(notificationRepo, requestsRepository, deliveriesRepository);
  const event = { entityId: approved.requestId };
  assert.equal((await events.processEventBridgeEvent('event-1', 'NGO_REQUEST_PARTIALLY_APPROVED', event)).createdCount, 1);
  assert.equal((await events.processEventBridgeEvent('event-1', 'NGO_REQUEST_PARTIALLY_APPROVED', event)).createdCount, 0);
  const notices = await notificationRepo.listNotifications(approved.ngoId, 20);
  assert.equal(notices.items.length, 1);
  await notificationRepo.markNotificationRead(approved.ngoId, notices.items[0].notificationId, now);
  console.log('DynamoDB Local integration passed: actual DynamoDB transactions, claim protection, verification, competing approvals, discrepancy and event deduplication.');
} finally {
  for (const name of created) await client.send(new DeleteTableCommand({ TableName: name })).catch(() => {});
  client.destroy();
}
