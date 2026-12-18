import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { requireRole } from '../../shared/auth';
import { errorResponse, successResponse } from '../../shared/response';
import { parseJsonBody } from '../../shared/validation';
import { NgoRequestsRepository } from '../../modules/ngo-requests/ngo-requests.repository';
import { DeliveriesRepository } from '../../modules/deliveries/deliveries.repository';
import { createDeliveryBodySchema } from '../../modules/deliveries/deliveries.schema';
import { CognitoDirectory } from '../../modules/admin/directory/cognito-directory';
import { persistAudit, publishAuditEvent } from '../../shared/audit-repository';
import { deliveryView } from '../../modules/deliveries/delivery-view';
import { ValidationError } from '../../shared/errors';
import { z } from 'zod';
import { DeliveriesService } from '../../modules/deliveries/deliveries.service';

const deliveriesService = new DeliveriesService(
  new DeliveriesRepository(),
  new NgoRequestsRepository()
);

/** POST /v1/admin/deliveries */
export async function handler(
  event: APIGatewayProxyEvent
): Promise<APIGatewayProxyResult> {
  try {
    const auth = requireRole(event, ['ADMIN']);
    const { requestId, volunteerId } = parseJsonBody(event, createDeliveryBodySchema.extend({ volunteerId: z.string().min(1).optional() }));
    if (volunteerId && !(await new CognitoDirectory().find('VOLUNTEER', volunteerId))?.active) throw new ValidationError('Choose an active volunteer.');
    const result = await deliveriesService.createDelivery(
      auth.userId,
      requestId
    );
    await persistAudit(result.auditLog);
    if (volunteerId) {
      const assigned = await deliveriesService.assignVolunteer(auth.userId, result.delivery.deliveryId, volunteerId);
      await persistAudit(assigned.auditLog);
      await publishAuditEvent(assigned.auditLog);
      return successResponse(deliveryView(assigned.delivery), 201);
    }
    return successResponse(deliveryView(result.delivery), 201);
  } catch (err) {
    return errorResponse(err);
  }
}
