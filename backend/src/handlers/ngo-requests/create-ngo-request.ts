import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { requireRole } from '../../shared/auth';
import { DynamoDBAuditLogsRepository } from '../../shared/audit';
import { EventBridgePublisher } from '../../shared/event-publisher';
import { errorResponse, successResponse } from '../../shared/response';
import { parseJsonBody } from '../../shared/validation';
import { DynamoDBInventoryRepository } from '../../repositories/dynamodbInventoryRepository';
import { InventoryService } from '../../services/inventoryService';
import { InventoryReadAdapter } from '../../modules/inventory/inventory-read.adapter';
import { NgoRequestsRepository } from '../../modules/ngo-requests/ngo-requests.repository';
import { createNgoRequestSchema } from '../../modules/ngo-requests/ngo-requests.schema';
import { NgoRequestsService } from '../../modules/ngo-requests/ngo-requests.service';

const inventoryService = new InventoryService(new DynamoDBInventoryRepository());
const ngoRequestsService = new NgoRequestsService(
  new NgoRequestsRepository(),
  new InventoryReadAdapter(inventoryService),
  new EventBridgePublisher(),
  new DynamoDBAuditLogsRepository()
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
