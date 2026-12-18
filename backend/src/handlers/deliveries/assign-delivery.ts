import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { requireRole } from '../../shared/auth';
import { errorResponse, successResponse } from '../../shared/response';
import { parseJsonBody, validateWithSchema } from '../../shared/validation';
import { NgoRequestsRepository } from '../../modules/ngo-requests/ngo-requests.repository';
import { DeliveriesRepository } from '../../modules/deliveries/deliveries.repository';
import {
  assignDeliveryBodySchema,
  deliveryIdParamSchema,
} from '../../modules/deliveries/deliveries.schema';
import { CognitoDirectory } from '../../modules/admin/directory/cognito-directory';
import { persistAudit, publishAuditEvent } from '../../shared/audit-repository';
import { deliveryView } from '../../modules/deliveries/delivery-view';
import { ValidationError } from '../../shared/errors';
import { DeliveriesService } from '../../modules/deliveries/deliveries.service';

const deliveriesService = new DeliveriesService(
  new DeliveriesRepository(),
  new NgoRequestsRepository()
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
    if (!(await new CognitoDirectory().find('VOLUNTEER', volunteerId))?.active) throw new ValidationError('Choose an active volunteer.');
    const { delivery, auditLog } = await deliveriesService.assignVolunteer(
      auth.userId,
      id,
      volunteerId
    );
    await persistAudit(auditLog);
    await publishAuditEvent(auditLog);
    return successResponse(deliveryView(delivery), 200);
  } catch (err) {
    return errorResponse(err);
  }
}
