import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { requireRole } from '../../shared/auth';
import { DynamoDBAuditLogsRepository } from '../../shared/audit';
import { EventBridgePublisher } from '../../shared/event-publisher';
import { errorResponse, successResponse } from '../../shared/response';
import { validateWithSchema } from '../../shared/validation';
import { DynamoDBInventoryRepository } from '../../repositories/dynamodbInventoryRepository';
import { InventoryService } from '../../services/inventoryService';
import { NgoRequestsRepository } from '../../modules/ngo-requests/ngo-requests.repository';
import { DeliveriesRepository } from '../../modules/deliveries/deliveries.repository';
import { deliveryIdParamSchema } from '../../modules/deliveries/deliveries.schema';
import { DeliveriesService } from '../../modules/deliveries/deliveries.service';

const deliveriesService = new DeliveriesService(
  new DeliveriesRepository(),
  new NgoRequestsRepository(),
  new InventoryService(new DynamoDBInventoryRepository()),
  new EventBridgePublisher(),
  new DynamoDBAuditLogsRepository()
);

/** POST /v1/deliveries/{id}/dispatch */
export async function handler(
  event: APIGatewayProxyEvent
): Promise<APIGatewayProxyResult> {
  try {
    const auth = requireRole(event, ['VOLUNTEER']);
    const { id } = validateWithSchema(
      deliveryIdParamSchema,
      event.pathParameters ?? {},
      'Invalid path parameters'
    );
    const { delivery, inventorySyncPending } =
      await deliveriesService.dispatchDelivery(auth.userId, id);
    return successResponse(delivery, 200, { inventorySyncPending });
  } catch (err) {
    return errorResponse(err);
  }
}
