import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { requireRole } from '../../shared/auth';
import { DynamoDBAuditLogsRepository } from '../../shared/audit';
import { EventBridgePublisher } from '../../shared/event-publisher';
import { errorResponse, successResponse } from '../../shared/response';
import { parseJsonBody, validateWithSchema } from '../../shared/validation';
import { NgoRequestsRepository } from '../../modules/ngo-requests/ngo-requests.repository';
import {
  rejectNgoRequestBodySchema,
  rejectNgoRequestParamSchema,
} from '../../modules/admin-requests/admin-requests.schema';
import { AdminRequestsService } from '../../modules/admin-requests/admin-requests.service';

const adminRequestsService = new AdminRequestsService(
  new NgoRequestsRepository(),
  undefined,
  new EventBridgePublisher(),
  new DynamoDBAuditLogsRepository()
);

/**
 * POST /v1/admin/requests/{id}/reject
 * Rejects a PENDING NGO stock request with a mandatory reason.
 */
export async function handler(
  event: APIGatewayProxyEvent
): Promise<APIGatewayProxyResult> {
  try {
    const auth = requireRole(event, ['ADMIN']);
    const { id } = validateWithSchema(
      rejectNgoRequestParamSchema,
      event.pathParameters ?? {},
      'Invalid path parameters'
    );
    const { reason } = parseJsonBody(event, rejectNgoRequestBodySchema);

    const { request } = await adminRequestsService.rejectRequest(
      auth.userId,
      id,
      reason
    );

    return successResponse(request, 200);
  } catch (err) {
    return errorResponse(err);
  }
}
