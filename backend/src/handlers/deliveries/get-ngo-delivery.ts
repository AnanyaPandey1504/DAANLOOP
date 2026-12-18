import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { requireRole } from '../../shared/auth';
import { errorResponse, successResponse } from '../../shared/response';
import { validateWithSchema } from '../../shared/validation';
import { NgoRequestsRepository } from '../../modules/ngo-requests/ngo-requests.repository';
import { DeliveriesRepository } from '../../modules/deliveries/deliveries.repository';
import { deliveryIdParamSchema } from '../../modules/deliveries/deliveries.schema';
import { deliveryView } from '../../modules/deliveries/delivery-view';
import { DeliveriesService } from '../../modules/deliveries/deliveries.service';

const deliveriesService = new DeliveriesService(
  new DeliveriesRepository(),
  new NgoRequestsRepository()
);

/** GET /v1/ngos/deliveries/{id} */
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
    const delivery = await deliveriesService.getNgoDelivery(auth.userId, id);
    return successResponse(deliveryView(delivery), 200);
  } catch (err) {
    return errorResponse(err);
  }
}
