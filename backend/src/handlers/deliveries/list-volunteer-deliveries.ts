import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { requireRole } from '../../shared/auth';
import { errorResponse, successResponse } from '../../shared/response';
import { validateWithSchema } from '../../shared/validation';
import { NgoRequestsRepository } from '../../modules/ngo-requests/ngo-requests.repository';
import { DeliveriesRepository } from '../../modules/deliveries/deliveries.repository';
import { listDeliveriesQuerySchema } from '../../modules/deliveries/deliveries.schema';
import { deliveryView } from '../../modules/deliveries/delivery-view';
import { DeliveriesService } from '../../modules/deliveries/deliveries.service';

const deliveriesService = new DeliveriesService(
  new DeliveriesRepository(),
  new NgoRequestsRepository()
);

/** GET /v1/volunteers/deliveries */
export async function handler(
  event: APIGatewayProxyEvent
): Promise<APIGatewayProxyResult> {
  try {
    const auth = requireRole(event, ['VOLUNTEER']);
    const query = validateWithSchema(
      listDeliveriesQuerySchema,
      event.queryStringParameters ?? {},
      'Invalid query parameters'
    );
    const { items, nextToken } = await deliveriesService.listVolunteerDeliveries(
      auth.userId,
      {
        limit: query.limit ?? 20,
        nextToken: query.nextToken,
      }
    );
    return successResponse(items.map(deliveryView), 200, {
      limit: query.limit ?? 20,
      ...(nextToken ? { nextToken } : {}),
    });
  } catch (err) {
    return errorResponse(err);
  }
}
