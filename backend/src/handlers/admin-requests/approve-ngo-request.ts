import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { requireRole } from '../../shared/auth';
import { errorResponse, successResponse } from '../../shared/response';
import { parseJsonBody, validateWithSchema } from '../../shared/validation';
import { NgoRequestsRepository } from '../../modules/ngo-requests/ngo-requests.repository';
import {
  approveNgoRequestBodySchema,
  approveNgoRequestParamSchema,
} from '../../modules/admin-requests/admin-requests.schema';
import { AdminRequestsService } from '../../modules/admin-requests/admin-requests.service';

// InventoryReservationService is intentionally omitted until Member 2's
// backend/src/services/inventoryService.ts is merged into this branch.
const adminRequestsService = new AdminRequestsService(
  new NgoRequestsRepository()
);

/**
 * POST /v1/admin/requests/{id}/approve
 * Approves or partially approves a PENDING NGO stock request.
 */
export async function handler(
  event: APIGatewayProxyEvent
): Promise<APIGatewayProxyResult> {
  try {
    const auth = requireRole(event, ['ADMIN']);
    const { id } = validateWithSchema(
      approveNgoRequestParamSchema,
      event.pathParameters ?? {},
      'Invalid path parameters'
    );
    const input = parseJsonBody(event, approveNgoRequestBodySchema);

    const { request } = await adminRequestsService.approveRequest(
      auth.userId,
      id,
      input
    );

    return successResponse(request, 200);
  } catch (err) {
    return errorResponse(err);
  }
}
