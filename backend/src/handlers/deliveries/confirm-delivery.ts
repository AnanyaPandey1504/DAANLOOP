import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { requireRole } from '../../shared/auth';
import { DynamoDBAuditLogsRepository } from '../../shared/audit';
import { EventBridgePublisher } from '../../shared/event-publisher';
import {
  DynamoDBIdempotencyKeysRepository,
  executeIdempotent,
} from '../../shared/idempotency';
import { errorResponse } from '../../shared/response';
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

const idempotencyRepository = new DynamoDBIdempotencyKeysRepository();

/** POST /v1/ngos/deliveries/{id}/confirm */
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

    return await executeIdempotent({
      event,
      actorId: auth.userId,
      operation: `POST:/v1/ngos/deliveries/${id}/confirm`,
      repository: idempotencyRepository,
      execute: async () => {
        const { delivery, inventorySyncPending } =
          await deliveriesService.confirmDelivery(auth.userId, id);
        return {
          data: delivery,
          statusCode: 200,
          meta: { inventorySyncPending },
        };
      },
    });
  } catch (err) {
    return errorResponse(err);
  }
}
