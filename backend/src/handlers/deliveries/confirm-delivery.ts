import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { requireRole } from '../../shared/auth';
import { successResponse, errorResponse } from '../../shared/response';
import { parseJsonBody, validateWithSchema } from '../../shared/validation';
import { requireIdempotencyKey } from '../../shared/idempotency';
import { deliveryIdParamSchema, reportDiscrepancyBodySchema } from '../../modules/deliveries/deliveries.schema';
import { transitionDelivery, receiptSchema } from '../../modules/deliveries/atomic-delivery';
import { deliveryView } from '../../modules/deliveries/delivery-view';

export async function handler(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  try {
    const auth = requireRole(event, ['NGO']);
    const { id } = validateWithSchema(deliveryIdParamSchema, event.pathParameters ?? {}, 'Invalid path parameters');
    const input = event.body ? parseJsonBody(event, receiptSchema) : {};
    const delivery = await transitionDelivery('confirm', auth.userId, id, input, requireIdempotencyKey(event));
    return successResponse(deliveryView(delivery));
  } catch (error) {
    return errorResponse(error);
  }
}
