import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { DynamoDBAuditLogsRepository } from '../../shared/audit';
import { requireRole } from '../../shared/auth';
import { errorResponse, successResponse } from '../../shared/response';
import { parseJsonBody } from '../../shared/validation';
import { NgoRequestsRepository } from '../../modules/ngo-requests/ngo-requests.repository';
import { DeliveriesRepository } from '../../modules/deliveries/deliveries.repository';
import { createDeliveryBodySchema } from '../../modules/deliveries/deliveries.schema';
import { DeliveriesService } from '../../modules/deliveries/deliveries.service';

const deliveriesService = new DeliveriesService(
  new DeliveriesRepository(),
  new NgoRequestsRepository(),
  undefined,
  undefined,
  new DynamoDBAuditLogsRepository()
);

/** POST /v1/admin/deliveries */
export async function handler(
  event: APIGatewayProxyEvent
): Promise<APIGatewayProxyResult> {
  try {
    const auth = requireRole(event, ['ADMIN']);
    const { requestId } = parseJsonBody(event, createDeliveryBodySchema);
    const { delivery } = await deliveriesService.createDelivery(
      auth.userId,
      requestId
    );
    return successResponse(delivery, 201);
  } catch (err) {
    return errorResponse(err);
  }
}
