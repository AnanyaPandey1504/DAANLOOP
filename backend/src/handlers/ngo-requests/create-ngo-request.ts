import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { requireRole } from '../../shared/auth';
import { errorResponse, successResponse } from '../../shared/response';
import { parseJsonBody } from '../../shared/validation';
import { MockInventoryService } from '../../modules/inventory/mock-inventory.service';
import { NgoRequestsRepository } from '../../modules/ngo-requests/ngo-requests.repository';
import { createNgoRequestSchema } from '../../modules/ngo-requests/ngo-requests.schema';
import { NgoRequestsService } from '../../modules/ngo-requests/ngo-requests.service';

const ngoRequestsService = new NgoRequestsService(
  new NgoRequestsRepository(),
  new MockInventoryService()
);

/**
 * POST /v1/ngos/requests
 * Creates a new NGO stock request in PENDING status.
 */
export async function handler(
  event: APIGatewayProxyEvent
): Promise<APIGatewayProxyResult> {
  try {
    const auth = requireRole(event, ['NGO']);
    const input = parseJsonBody(event, createNgoRequestSchema);
    const { request } = await ngoRequestsService.createRequest(auth.userId, input);

    return successResponse(request, 201);
  } catch (err) {
    return errorResponse(err);
  }
}
