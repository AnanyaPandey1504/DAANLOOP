import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { requireRole } from '../../../shared/auth';
import { errorResponse, successResponse } from '../../../shared/response';
import { validateWithSchema } from '../../../shared/validation';
import { AdminVolunteersRepository } from '../../../modules/admin/volunteers/admin-volunteers.repository';
import { adminVolunteerIdParamSchema } from '../../../modules/admin/volunteers/admin-volunteers.schema';
import { AdminVolunteersService } from '../../../modules/admin/volunteers/admin-volunteers.service';

import { CognitoDirectory } from '../../../modules/admin/directory/cognito-directory';
import { DynamoDBCollectionRepository } from '../../../repositories/dynamodbCollectionRepository';

const collection = new DynamoDBCollectionRepository();
const adminVolunteersService = new AdminVolunteersService(new AdminVolunteersRepository(), new CognitoDirectory(), {
  getVolunteerCollectionMetrics: async (id) => {
    const batches = await collection.getBatchesByVolunteer(id);
    return { assignedCollectionBatchesCount: batches.length, completedCollectionsCount: batches.filter((row) => ['VERIFIED', 'PARTIALLY_VERIFIED'].includes(row.status)).length };
  },
});

/**
 * GET /v1/admin/volunteers/{id}
 * Returns volunteer details and operational activity for ADMIN users.
 */
export async function handler(
  event: APIGatewayProxyEvent
): Promise<APIGatewayProxyResult> {
  try {
    requireRole(event, ['ADMIN']);
    const { id } = validateWithSchema(
      adminVolunteerIdParamSchema,
      event.pathParameters ?? {},
      'Invalid path parameters'
    );
    const volunteer = await adminVolunteersService.getVolunteerById(id);
    return successResponse(volunteer, 200);
  } catch (err) {
    return errorResponse(err);
  }
}
