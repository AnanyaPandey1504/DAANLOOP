import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { requireRole } from '../../shared/auth';
import { DynamoDBAuditLogsRepository } from '../../shared/audit';
import { EventBridgePublisher } from '../../shared/event-publisher';
import { errorResponse, successResponse } from '../../shared/response';
import { parseJsonBody, validateWithSchema } from '../../shared/validation';
import { NgoRequestsRepository } from '../../modules/ngo-requests/ngo-requests.repository';
import { DeliveriesRepository } from '../../modules/deliveries/deliveries.repository';
import {
  assignDeliveryBodySchema,
  deliveryIdParamSchema,
} from '../../modules/deliveries/deliveries.schema';
import { DeliveriesService } from '../../modules/deliveries/deliveries.service';

const deliveriesService = new DeliveriesService(
  new DeliveriesRepository(),
  new NgoRequestsRepository(),
  undefined,
  new EventBridgePublisher(),
  new DynamoDBAuditLogsRepository()
);

/** POST /v1/admin/deliveries/{id}/assign */
export async function handler(
  event: APIGatewayProxyEvent
): Promise<APIGatewayProxyResult> {
  try {
    const auth = requireRole(event, ['ADMIN']);
    const { id } = validateWithSchema(
      deliveryIdParamSchema,
      event.pathParameters ?? {},
      'Invalid path parameters'
    );
    const { volunteerId } = parseJsonBody(event, assignDeliveryBodySchema);
    const { delivery } = await deliveriesService.assignVolunteer(
      auth.userId,
      id,
      volunteerId
    );
    return successResponse(delivery, 200);
  } catch (err) {
    return errorResponse(err);
  }
}
