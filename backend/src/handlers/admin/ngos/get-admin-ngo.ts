import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { requireRole } from '../../../shared/auth';
import { CognitoDirectoryAdapter } from '../../../shared/cognito-directory';
import { errorResponse, successResponse } from '../../../shared/response';
import { validateWithSchema } from '../../../shared/validation';
import { AdminNgosRepository } from '../../../modules/admin/ngos/admin-ngos.repository';
import { adminNgoIdParamSchema } from '../../../modules/admin/ngos/admin-ngos.schema';
import { AdminNgosService } from '../../../modules/admin/ngos/admin-ngos.service';

const adminNgosService = new AdminNgosService(
  new AdminNgosRepository(),
  new CognitoDirectoryAdapter()
);

/**
 * GET /v1/admin/ngos/{id}
 * Returns NGO details and activity summary for ADMIN users.
 */
export async function handler(
  event: APIGatewayProxyEvent
): Promise<APIGatewayProxyResult> {
  try {
    requireRole(event, ['ADMIN']);
    const { id } = validateWithSchema(
      adminNgoIdParamSchema,
      event.pathParameters ?? {},
      'Invalid path parameters'
    );
    const ngo = await adminNgosService.getNgoById(id);
    return successResponse(ngo, 200);
  } catch (err) {
    return errorResponse(err);
  }
}
