import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { persistAudit, publishAuditEvent } from '../../shared/audit-repository';
import { requireRole } from '../../shared/auth';
import { errorResponse, successResponse } from '../../shared/response';
import { parseJsonBody } from '../../shared/validation';
import { RealInventoryReadService } from '../../modules/inventory/dynamodb-inventory-read.service';
import { NgoRequestsRepository } from '../../modules/ngo-requests/ngo-requests.repository';
import { createNgoRequestSchema } from '../../modules/ngo-requests/ngo-requests.schema';
import { NgoRequestsService } from '../../modules/ngo-requests/ngo-requests.service';

const ngoRequestsService = new NgoRequestsService(
  new NgoRequestsRepository(),
  new RealInventoryReadService()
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
    const { request, auditLog } = await ngoRequestsService.createRequest(auth.userId, input);
    await persistAudit(auditLog);
    await publishAuditEvent(auditLog);

    return successResponse(request, 201);
  } catch (err) {
    return errorResponse(err);
  }
}
