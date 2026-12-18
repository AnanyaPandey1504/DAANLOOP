import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { requireRole } from '../../../shared/auth';
import { CognitoDirectoryAdapter } from '../../../shared/cognito-directory';
import { errorResponse, successResponse } from '../../../shared/response';
import { validateWithSchema } from '../../../shared/validation';
import { AdminNgosRepository } from '../../../modules/admin/ngos/admin-ngos.repository';
import { listAdminNgosQuerySchema } from '../../../modules/admin/ngos/admin-ngos.schema';
import { AdminNgosService } from '../../../modules/admin/ngos/admin-ngos.service';

const adminNgosService = new AdminNgosService(
  new AdminNgosRepository(),
  new CognitoDirectoryAdapter()
);

/**
 * GET /v1/admin/ngos
 * Lists registered NGOs for ADMIN users.
 */
export async function handler(
  event: APIGatewayProxyEvent
): Promise<APIGatewayProxyResult> {
  try {
    requireRole(event, ['ADMIN']);
    const query = validateWithSchema(
      listAdminNgosQuerySchema,
      event.queryStringParameters ?? {},
      'Invalid query parameters'
    );
    const { items, nextToken } = await adminNgosService.listNgos({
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
