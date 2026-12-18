import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { DynamoDBAuditLogsRepository } from '../../shared/audit';
import { requireRole } from '../../shared/auth';
import { errorResponse, successResponse } from '../../shared/response';
import { validateWithSchema } from '../../shared/validation';
import { NotificationsRepository } from '../../modules/notifications/notifications.repository';
import { notificationIdParamSchema } from '../../modules/notifications/notifications.schema';
import { NotificationsService } from '../../modules/notifications/notifications.service';

const notificationsService = new NotificationsService(
  new NotificationsRepository(),
  new DynamoDBAuditLogsRepository()
);

/**
 * POST /v1/notifications/{id}/read
 * Marks a notification as read for the authenticated recipient.
 */
export async function handler(
  event: APIGatewayProxyEvent
): Promise<APIGatewayProxyResult> {
  try {
    const auth = requireRole(event, ['ADMIN', 'VOLUNTEER', 'NGO']);
    const { id } = validateWithSchema(
      notificationIdParamSchema,
      event.pathParameters ?? {},
      'Invalid path parameters'
    );

    const { notification } = await notificationsService.markAsRead(
      auth.userId,
      id
    );

    return successResponse(notification, 200);
  } catch (err) {
    return errorResponse(err);
  }
}
