import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { requireRole } from '../../shared/auth';
import { errorResponse, successResponse } from '../../shared/response';
import { validateWithSchema } from '../../shared/validation';
import { NotificationsRepository } from '../../modules/notifications/notifications.repository';
import { listNotificationsQuerySchema } from '../../modules/notifications/notifications.schema';
import { NotificationsService } from '../../modules/notifications/notifications.service';

const notificationsService = new NotificationsService(
  new NotificationsRepository()
);

/**
 * GET /v1/notifications
 * Lists notifications belonging to the authenticated user.
 */
export async function handler(
  event: APIGatewayProxyEvent
): Promise<APIGatewayProxyResult> {
  try {
    const auth = requireRole(event, ['ADMIN', 'VOLUNTEER', 'NGO']);
    const query = validateWithSchema(
      listNotificationsQuerySchema,
      event.queryStringParameters ?? {},
      'Invalid query parameters'
    );

    const { items, nextToken } = await notificationsService.listForUser(
      auth.userId,
      {
        limit: query.limit ?? 20,
        nextToken: query.nextToken,
      }
    );

    return successResponse(items.map((entry) => ({ ...entry, id: entry.notificationId, read: entry.isRead })), 200, {
      limit: query.limit ?? 20,
      ...(nextToken ? { nextToken } : {}),
    });
  } catch (err) {
    return errorResponse(err);
  }
}
