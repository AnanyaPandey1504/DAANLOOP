import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { z } from 'zod';
import { requireRole, type AuthContext } from '../../shared/auth';
import { AppError, ConflictError, ForbiddenError, InternalError, NotFoundError, ValidationError } from '../../shared/errors';
import { parseJsonBody, validateWithSchema } from '../../shared/validation';
import { successResponse, errorResponse } from '../../shared/response';
import { requireIdempotencyKey } from '../../shared/idempotency';
import { DynamoDBCollectionRepository } from '../../repositories/dynamodbCollectionRepository';
import { buildBatchView } from '../../repositories/batch-view';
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

export const batchView = (batch: CollectionBatch) => buildBatchView(batch, repository);

const idFrom = (event: APIGatewayProxyEvent) => validateWithSchema(z.string().min(1).max(100), event.pathParameters?.id, 'Invalid ID');
const isAdmin = (auth: AuthContext) => auth.roles.includes('ADMIN');
const batchActor = (auth: AuthContext) => ({ actorId: auth.userId, actorRole: isAdmin(auth) ? 'ADMIN' as const : 'VOLUNTEER' as const });

function handler(work: (event: APIGatewayProxyEvent, auth: AuthContext) => Promise<unknown>, status = 200) {
  return async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
    try {
      return successResponse(await work(event, requireRole(event, ['VOLUNTEER', 'ADMIN'])), status);
    } catch (error) {
      if (error instanceof AppError) return errorResponse(error);
      if (error instanceof Error) {
        if (error.message.includes('not found')) return errorResponse(new NotFoundError(error.message));
        if (error.message.includes('not assigned')) return errorResponse(new ForbiddenError(error.message));
        if (/Unexpected category|Declared quantity mismatch|Usable and rejected|Missing verification|belongs to another location/.test(error.message)) {
          return errorResponse(new ValidationError(error.message));
        }
        if (/changed|status|conflict|cannot be assigned|Only .* batches|not available for collection|Idempotency/i.test(error.message)) {
          return errorResponse(new ConflictError(error.message));
        }
      }
      console.error('Unhandled volunteer handler error:', error instanceof Error ? error.name : 'UnknownError');
      return errorResponse(new InternalError());
    }
  };
}

export const profile = handler(async (_event, auth) => ({ volunteerId: auth.userId, email: auth.email, role: auth.roles[0] }));
export const pendingDonations = handler(async (event) => {
  const locations = await donations.listLocations();
  const filter = event.queryStringParameters?.locationId
    ? validateWithSchema(z.string().trim().min(1).max(100), event.queryStringParameters.locationId, 'Invalid location ID')
    : undefined;
  const selected = filter ? locations.filter((row) => row.locationId === filter) : locations;
  const rows = await Promise.all(selected.map((row) => donations.listAtLocation(row.locationId, true)));
  return rows.flat().map(publicDonation);
});
async function requireVolunteerDonationAssignment(donationId: string, auth: AuthContext) {
  // Admins may inspect donations. Volunteers may access details/photos only
  // when the donation belongs to a batch assigned to their own account.
  if (isAdmin(auth)) return;
  const assignedBatches = await repository.getBatchesByVolunteer(auth.userId);
  const isAssigned = assignedBatches.some((batch) => batch.donationIds.includes(donationId));
  // Return 404 rather than revealing whether another volunteer owns the donation.
  if (!isAssigned) throw new NotFoundError('Donation not found.');
}

export const donationDetails = handler(async (event, auth) => {
  const donationId = idFrom(event);
  await requireVolunteerDonationAssignment(donationId, auth);
  const row = await donations.get(donationId);
  if (!row || row.status === 'DRAFT') throw new NotFoundError('Donation not found.');
  return { ...publicDonation(row), photoUrl: row.photoKey ? await photos.presignRead(row.photoKey) : undefined };
});
export const photoRead = handler(async (event, auth) => {
  const donationId = idFrom(event);
  await requireVolunteerDonationAssignment(donationId, auth);
  const row = await donations.get(donationId);
  if (!row || row.status === 'DRAFT' || !row.photoKey) throw new NotFoundError('Photo not found.');
  return { photoUrl: await photos.presignRead(row.photoKey) };
});
export const tasks = handler(async (_event, auth) => {
  const assigned = isAdmin(auth)
    ? await repository.listAllBatches()
    : [...await repository.getBatchesByStatus('CREATED'), ...await repository.getBatchesByVolunteer(auth.userId)];
  const sortedBatches = assigned.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const deliveryPage = isAdmin(auth) ? await deliveries.listAllDeliveries(100) : await deliveries.listByVolunteer(auth.userId, 100);
  return { batches: await Promise.all(sortedBatches.map(batchView)), deliveries: deliveryPage.items.map(deliveryView) };
});
export const createBatch = handler(async (event, auth) => batchView(await collection.createBatch(parseJsonBody(event, createCollectionBatchSchema), batchActor(auth))), 201);
export const assignBatch = handler(async (event, auth) => {
  const input = event.body ? parseJsonBody(event, z.object({ volunteerId: z.string().min(1).optional() })) : {};
  if (!isAdmin(auth) && input.volunteerId && input.volunteerId !== auth.userId) throw new ForbiddenError('Volunteers can only assign themselves.');
  const volunteerId = input.volunteerId ?? (!isAdmin(auth) ? auth.userId : undefined);
  if (!volunteerId) throw new ValidationError('Select a volunteer.');
  if (isAdmin(auth) && !(await new CognitoDirectory().find('VOLUNTEER', volunteerId))?.active) throw new ValidationError('Choose an active volunteer.');
  return batchView(await collection.assignBatch(idFrom(event), { volunteerId }, batchActor(auth)));
});
export const cancelBatch = handler(async (event, auth) => {
  if (!isAdmin(auth)) throw new ForbiddenError('Only an admin can cancel a collection batch.');
  return batchView(await collection.cancelBatch(idFrom(event), batchActor(auth)));
});
export const collectBatch = handler(async (event, auth) => {
  const id = idFrom(event);
  const batch = await repository.getBatch(id);
  if (!batch) throw new NotFoundError('Collection batch not found.');
  if (isAdmin(auth) && !batch.assignedVolunteerId) throw new ConflictError('Assign the batch before collecting.');
  const assignee = isAdmin(auth) ? batch.assignedVolunteerId! : auth.userId;
  return batchView(await collection.collectBatch(id, assignee, batchActor(auth)));
});
export const verifyBatch = handler(async (event, auth) => {
  const id = idFrom(event);
  const batch = await repository.getBatch(id);
  if (!batch) throw new NotFoundError('Collection batch not found.');
  if (isAdmin(auth) && !batch.assignedVolunteerId) throw new ConflictError('Assign the batch before verifying.');
  const assignee = isAdmin(auth) ? batch.assignedVolunteerId! : auth.userId;
  const input = parseJsonBody(event, donationInspectionSchema);
  return batchView(await collection.verifyDonations(id, assignee, input.donations, requireIdempotencyKey(event), batchActor(auth)));
});
