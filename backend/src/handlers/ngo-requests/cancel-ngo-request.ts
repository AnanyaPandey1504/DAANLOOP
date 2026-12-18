import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { DynamoDBAuditLogsRepository } from '../../shared/audit';
import { requireRole } from '../../shared/auth';
import { errorResponse, successResponse } from '../../shared/response';
import { validateWithSchema } from '../../shared/validation';
import { MockInventoryService } from '../../modules/inventory/mock-inventory.service';
import { NgoRequestsRepository } from '../../modules/ngo-requests/ngo-requests.repository';
import { ngoRequestIdParamSchema } from '../../modules/ngo-requests/ngo-requests.schema';
import { NgoRequestsService } from '../../modules/ngo-requests/ngo-requests.service';

const ngoRequestsService = new NgoRequestsService(
  new NgoRequestsRepository(),
  new MockInventoryService(),
  undefined,
  new DynamoDBAuditLogsRepository()
);

/**
 * POST /v1/ngos/requests/{id}/cancel
 * Cancels a PENDING NGO stock request owned by the authenticated NGO.
 */
export async function handler(
  event: APIGatewayProxyEvent
): Promise<APIGatewayProxyResult> {
  try {
    const auth = requireRole(event, ['NGO']);
    const { id } = validateWithSchema(
      ngoRequestIdParamSchema,
      event.pathParameters ?? {},
      'Invalid path parameters'
    );

    const { request } = await ngoRequestsService.cancelRequestForNgo(
      auth.userId,
      id
    );

    return successResponse(request, 200);
  } catch (err) {
    return errorResponse(err);
  }
}
