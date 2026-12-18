import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { requireRole } from '../../shared/auth';
import { DynamoDBAuditLogsRepository } from '../../shared/audit';
import { EventBridgePublisher } from '../../shared/event-publisher';
import { errorResponse, successResponse } from '../../shared/response';
import { parseJsonBody, validateWithSchema } from '../../shared/validation';
import { DynamoDBInventoryRepository } from '../../repositories/dynamodbInventoryRepository';
import { InventoryService } from '../../services/inventoryService';
import { NgoRequestsRepository } from '../../modules/ngo-requests/ngo-requests.repository';
import { DeliveriesRepository } from '../../modules/deliveries/deliveries.repository';
import {
  deliveryIdParamSchema,
  reportDiscrepancyBodySchema,
} from '../../modules/deliveries/deliveries.schema';
import { DeliveriesService } from '../../modules/deliveries/deliveries.service';

const deliveriesService = new DeliveriesService(
  new DeliveriesRepository(),
  new NgoRequestsRepository(),
  new InventoryService(new DynamoDBInventoryRepository()),
  new EventBridgePublisher(),
  new DynamoDBAuditLogsRepository()
);

/** POST /v1/ngos/deliveries/{id}/discrepancy */
export async function handler(
  event: APIGatewayProxyEvent
): Promise<APIGatewayProxyResult> {
  try {
    const auth = requireRole(event, ['NGO']);
    const { id } = validateWithSchema(
      deliveryIdParamSchema,
      event.pathParameters ?? {},
      'Invalid path parameters'
    );
    const body = parseJsonBody(event, reportDiscrepancyBodySchema);
    const { delivery, inventorySyncPending } =
      await deliveriesService.reportDiscrepancy(auth.userId, id, body);
    return successResponse(delivery, 200, { inventorySyncPending });
  } catch (err) {
    return errorResponse(err);
  }
}
