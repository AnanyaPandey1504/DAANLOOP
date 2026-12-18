import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { z } from 'zod';
import { requireRole, type AuthContext } from '../../shared/auth';
import { AppError, ConflictError, ForbiddenError, InternalError, NotFoundError, ValidationError } from '../../shared/errors';
import { parseJsonBody, validateWithSchema } from '../../shared/validation';
import { successResponse, errorResponse } from '../../shared/response';
import { requireIdempotencyKey } from '../../shared/idempotency';
import { DynamoDBCollectionRepository } from '../../repositories/dynamodbCollectionRepository';
import { CollectionService } from '../../services/collectionService';
import { DonationRepository } from '../../modules/donations/donation.repository';
import { DonationPhotos } from '../../modules/donations/donation-storage';
import { publicDonation } from '../../modules/donations/donation.service';
import { createCollectionBatchSchema } from '../../validators/collectionValidators';
import { donationInspectionSchema } from '../../validators/donation-inspections';
import { CognitoDirectory } from '../../modules/admin/directory/cognito-directory';
import { DeliveriesRepository } from '../../modules/deliveries/deliveries.repository';
import { deliveryView } from '../../modules/deliveries/delivery-view';
import type { CollectionBatch } from '../../types/collection.types';

const repository = new DynamoDBCollectionRepository();
const collection = new CollectionService(repository, repository);
const donations = new DonationRepository();
const deliveries = new DeliveriesRepository();
const photos = new DonationPhotos();

export async function batchView(batch: CollectionBatch) {
  const detail = await Promise.all(batch.donationIds.map((id) => repository.getDonation(id)));
  return {
    ...batch, id: batch.batchId, assigned: Boolean(batch.assignedVolunteerId),
    inspections: batch.verification?.inspections,
    status: batch.status === 'ASSIGNED' ? 'CREATED' : batch.status === 'PARTIALLY_VERIFIED' ? 'VERIFIED' : batch.status,
    donations: detail.flatMap((row) => row ? [{ donationId: row.donationId, declaredItems: row.items }] : []),
  };
}

const idFrom = (event: APIGatewayProxyEvent) => validateWithSchema(z.string().min(1).max(100), event.pathParameters?.id, 'Invalid ID');
const isAdmin = (auth: AuthContext) => auth.roles.includes('ADMIN');
function handler(work: (event: APIGatewayProxyEvent, auth: AuthContext) => Promise<unknown>, status = 200) {
  return async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
    try {
      return successResponse(await work(event, requireRole(event, ['VOLUNTEER', 'ADMIN'])), status);
    } catch (error) {
      if (error instanceof AppError) return errorResponse(error);
      if (error instanceof Error) {
        if (error.message.includes('not found')) return errorResponse(new NotFoundError(error.message));
        if (error.message.includes('not assigned')) return errorResponse(new ForbiddenError(error.message));
        if (/changed|status|conflict|cannot be assigned|Only .* batches/.test(error.message)) return errorResponse(new ConflictError(error.message));
      }
      return errorResponse(new InternalError());
    }
  };
}

export const profile = handler(async (_event, auth) => ({ volunteerId: auth.userId, email: auth.email, role: auth.roles[0] }));
export const pendingDonations = handler(async (event) => {
  const locations = await donations.listLocations();
  const filter = event.queryStringParameters?.locationId;
  const selected = filter ? locations.filter((row) => row.locationId === filter) : locations;
  const rows = await Promise.all(selected.map((row) => donations.listAtLocation(row.locationId, true)));
  return rows.flat().map(publicDonation);
});
export const donationDetails = handler(async (event) => {
  const row = await donations.get(idFrom(event));
  if (!row || row.status === 'DRAFT') throw new NotFoundError('Donation not found.');
  return { ...publicDonation(row), photoUrl: row.photoKey ? await photos.presignRead(row.photoKey) : undefined };
});
export const photoRead = handler(async (event) => {
  const row = await donations.get(idFrom(event));
  if (!row || row.status === 'DRAFT' || !row.photoKey) throw new NotFoundError('Photo not found.');
  return { photoUrl: await photos.presignRead(row.photoKey) };
});
export const tasks = handler(async (_event, auth) => {
  const assigned = isAdmin(auth) ?
    (await Promise.all(['CREATED','ASSIGNED','COLLECTED','VERIFIED','PARTIALLY_VERIFIED'].map((status) => repository.getBatchesByStatus(status as CollectionBatch['status'])))).flat() :
    [...await repository.getBatchesByStatus('CREATED'), ...await repository.getBatchesByVolunteer(auth.userId)];
  const deliveryPage = isAdmin(auth) ? await deliveries.listAllDeliveries(100) : await deliveries.listByVolunteer(auth.userId, 100);
  return { batches: await Promise.all(assigned.map(batchView)), deliveries: deliveryPage.items.map(deliveryView) };
});
export const createBatch = handler(async (event) => batchView(await collection.createBatch(parseJsonBody(event, createCollectionBatchSchema))), 201);
export const assignBatch = handler(async (event, auth) => {
  const input = event.body ? parseJsonBody(event, z.object({ volunteerId: z.string().min(1).optional() })) : {};
  if (!isAdmin(auth) && input.volunteerId && input.volunteerId !== auth.userId) throw new ForbiddenError('Volunteers can only assign themselves.');
  const volunteerId = input.volunteerId ?? (!isAdmin(auth) ? auth.userId : undefined);
  if (!volunteerId) throw new ValidationError('Select a volunteer.');
  if (isAdmin(auth) && !(await new CognitoDirectory().find('VOLUNTEER', volunteerId))?.active) throw new ValidationError('Choose an active volunteer.');
  return batchView(await collection.assignBatch(idFrom(event), { volunteerId }));
});
export const collectBatch = handler(async (event, auth) => {
  const id = idFrom(event);
  const batch = await repository.getBatch(id);
  if (!batch) throw new NotFoundError('Collection batch not found.');
  const assignee = isAdmin(auth) ? batch.assignedVolunteerId ?? '' : auth.userId;
  return batchView(await collection.collectBatch(id, assignee));
});
export const verifyBatch = handler(async (event, auth) => {
  const id = idFrom(event);
  const batch = await repository.getBatch(id);
  if (!batch) throw new NotFoundError('Collection batch not found.');
  const assignee = isAdmin(auth) ? batch.assignedVolunteerId ?? '' : auth.userId;
  const input = parseJsonBody(event, donationInspectionSchema);
  return batchView(await collection.verifyDonations(id, assignee, input.donations, requireIdempotencyKey(event)));
});
