import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { requireRole } from '../../../shared/auth';
import { CognitoDirectoryAdapter } from '../../../shared/cognito-directory';
import { errorResponse, successResponse } from '../../../shared/response';
import { validateWithSchema } from '../../../shared/validation';
import { AdminVolunteersRepository } from '../../../modules/admin/volunteers/admin-volunteers.repository';
import { listAdminVolunteersQuerySchema } from '../../../modules/admin/volunteers/admin-volunteers.schema';
import { AdminVolunteersService } from '../../../modules/admin/volunteers/admin-volunteers.service';

const adminVolunteersService = new AdminVolunteersService(
  new AdminVolunteersRepository(),
  new CognitoDirectoryAdapter()
);

/**
 * GET /v1/admin/volunteers
 * Lists registered volunteers for ADMIN users.
 */
export async function handler(
  event: APIGatewayProxyEvent
): Promise<APIGatewayProxyResult> {
  try {
    requireRole(event, ['ADMIN']);
    const query = validateWithSchema(
      listAdminVolunteersQuerySchema,
      event.queryStringParameters ?? {},
      'Invalid query parameters'
    );
    const { items, nextToken } = await adminVolunteersService.listVolunteers({
      limit: query.limit ?? 20,
      nextToken: query.nextToken,
    });
    return successResponse(items, 200, {
      limit: query.limit ?? 20,
      ...(nextToken ? { nextToken } : {}),
    });
  } catch (err) {
    return errorResponse(err);
  }
}
