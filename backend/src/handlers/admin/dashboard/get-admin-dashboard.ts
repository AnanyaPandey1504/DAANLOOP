import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { requireRole } from '../../../shared/auth';
import { errorResponse, successResponse } from '../../../shared/response';
import { scanRows } from '../../../shared/read-all';
import { requireEnv } from '../../../shared/env';
import { DonationRepository, type DonationRecord } from '../../../modules/donations/donation.repository';
import { publicDonation } from '../../../modules/donations/donation.service';
import { DynamoDBInventoryRepository } from '../../../repositories/dynamodbInventoryRepository';
import { DynamoDBCollectionRepository } from '../../../repositories/dynamodbCollectionRepository';
import { buildBatchView } from '../../../repositories/batch-view';
import { inventoryView } from '../../../modules/inventory/inventory-view';
import type { CollectionBatch } from '../../../types/collection.types';
import type { NgoRequestRecord } from '../../../modules/ngo-requests/ngo-requests.types';
import type { DeliveryRecord } from '../../../modules/deliveries/deliveries.types';
import { deliveryView } from '../../../modules/deliveries/delivery-view';
import { CognitoDirectory } from '../../../modules/admin/directory/cognito-directory';
import type { AuditLogEntry } from '../../../shared/audit';
import { publicRegistration, type RegistrationRequest } from '../../../modules/registration/registration';

const collectionRepository = new DynamoDBCollectionRepository();

export async function handler(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  try {
    requireRole(event, ['ADMIN']);
    const directory = new CognitoDirectory();
    const registrationsTable = process.env.REGISTRATION_REQUESTS_TABLE;
    const [donations, batches, requests, deliveries, records, locations, volunteers, ngos, audits, registrations] = await Promise.all([
      scanRows<DonationRecord>(requireEnv('DONATIONS_TABLE')),
      scanRows<CollectionBatch>(requireEnv('COLLECTION_BATCHES_TABLE')),
      scanRows<NgoRequestRecord>(requireEnv('NGO_REQUESTS_TABLE')),
      scanRows<DeliveryRecord>(requireEnv('DELIVERIES_TABLE')),
      new DynamoDBInventoryRepository().getInventory(), new DonationRepository().listLocations(),
      directory.all('VOLUNTEER'), directory.all('NGO'), scanRows<AuditLogEntry>(requireEnv('AUDIT_LOGS_TABLE')),
      registrationsTable ? scanRows<RegistrationRequest>(registrationsTable) : Promise.resolve([]),
    ]);
    const sortedLocations = [...locations].sort((a, b) => a.locationId.localeCompare(b.locationId));
    const sortedDonations = donations
      .filter((row) => row.status !== 'DRAFT')
      .sort((a, b) => (b.submittedAt ?? b.createdAt).localeCompare(a.submittedAt ?? a.createdAt))
      .map(publicDonation);
    const sortedBatches = [...batches].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const sortedRequests = [...requests].sort((a, b) => a.requestedAt.localeCompare(b.requestedAt));
    const sortedDeliveries = [...deliveries].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(deliveryView);
    const sortedRegistrations = registrations
      .filter((row) => row.status !== 'CREATING')
      .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt))
      .map(publicRegistration);
    return successResponse({
      donations: sortedDonations,
      batches: await Promise.all(sortedBatches.map((batch) => buildBatchView(batch, collectionRepository))),
      requests: sortedRequests,
      deliveries: sortedDeliveries,
      ...inventoryView(records, sortedLocations.map((location) => location.locationId)),
      locations: sortedLocations, volunteers, ngos,
      registrations: sortedRegistrations,
      audits: audits.sort((a, b) => b.timestamp.localeCompare(a.timestamp)).map((row) => ({ ...row, subject: row.entityId, role: row.actorRole, at: row.timestamp })),
    });
  } catch (error) { return errorResponse(error); }
}
