import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { requireRole } from '../../../shared/auth';
import { errorResponse, successResponse } from '../../../shared/response';
import { scanRows } from '../../../shared/read-all';
import { requireEnv } from '../../../shared/env';
import { DonationRepository, type DonationRecord } from '../../../modules/donations/donation.repository';
import { publicDonation } from '../../../modules/donations/donation.service';
import { DynamoDBInventoryRepository } from '../../../repositories/dynamodbInventoryRepository';
import { inventoryView } from '../../../modules/inventory/inventory-view';
import type { CollectionBatch } from '../../../types/collection.types';
import type { NgoRequestRecord } from '../../../modules/ngo-requests/ngo-requests.types';
import type { DeliveryRecord } from '../../../modules/deliveries/deliveries.types';
import { deliveryView } from '../../../modules/deliveries/delivery-view';
import { CognitoDirectory } from '../../../modules/admin/directory/cognito-directory';
import type { AuditLogEntry } from '../../../shared/audit';
import { batchView } from '../../volunteers/index';

export async function handler(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  try {
    requireRole(event, ['ADMIN']);
    const directory = new CognitoDirectory();
    const [donations, batches, requests, deliveries, records, locations, volunteers, ngos, audits] = await Promise.all([
      scanRows<DonationRecord>(requireEnv('DONATIONS_TABLE')),
      scanRows<CollectionBatch>(requireEnv('COLLECTION_BATCHES_TABLE')),
      scanRows<NgoRequestRecord>(requireEnv('NGO_REQUESTS_TABLE')),
      scanRows<DeliveryRecord>(requireEnv('DELIVERIES_TABLE')),
      new DynamoDBInventoryRepository().getInventory(), new DonationRepository().listLocations(),
      directory.all('VOLUNTEER'), directory.all('NGO'), scanRows<AuditLogEntry>(requireEnv('AUDIT_LOGS_TABLE')),
    ]);
    return successResponse({
      donations: donations.filter((row) => row.status !== 'DRAFT').map(publicDonation),
      batches: await Promise.all(batches.map(batchView)), requests, deliveries: deliveries.map(deliveryView),
      ...inventoryView(records, locations.map((location) => location.locationId)),
      locations, volunteers, ngos,
      audits: audits.sort((a,b) => b.timestamp.localeCompare(a.timestamp)).map((row) => ({ ...row, subject: row.entityId, role: row.actorRole, at: row.timestamp })),
    });
  } catch (error) { return errorResponse(error); }
}
