import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { requireRole } from '../../shared/auth';
import { successResponse, errorResponse } from '../../shared/response';
import { parseJsonBody, validateWithSchema } from '../../shared/validation';
import { requireIdempotencyKey } from '../../shared/idempotency';
import { deliveryIdParamSchema, reportDiscrepancyBodySchema } from '../../modules/deliveries/deliveries.schema';
import { transitionDelivery } from '../../modules/deliveries/atomic-delivery';
import { deliveryView } from '../../modules/deliveries/delivery-view';

export async function handler(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  try {
    const auth = requireRole(event, ['VOLUNTEER']);
    const { id } = validateWithSchema(deliveryIdParamSchema, event.pathParameters ?? {}, 'Invalid path parameters');
    const input = {};
    const delivery = await transitionDelivery('dispatch', auth.userId, id, input);
    return successResponse(deliveryView(delivery));
  } catch (error) {
    return errorResponse(error);
  }
}
