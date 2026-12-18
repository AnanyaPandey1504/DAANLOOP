import type { EventBridgeEvent } from 'aws-lambda';
import { CognitoDirectory } from '../../modules/admin/directory/cognito-directory';
import { DeliveriesRepository } from '../../modules/deliveries/deliveries.repository';
import { NgoRequestsRepository } from '../../modules/ngo-requests/ngo-requests.repository';
import { NotificationEventsService } from '../../modules/notifications/notification-events.service';
import { NotificationsRepository } from '../../modules/notifications/notifications.repository';
import type { ProcessEventResult } from '../../modules/notifications/notification-events.service';

const notificationEventsService = new NotificationEventsService(
  new NotificationsRepository(),
  new NgoRequestsRepository(),
  new DeliveriesRepository(),
  new CognitoDirectory()
);

/**
 * EventBridge consumer Lambda for domain notification events.
 * Transient DynamoDB errors propagate so EventBridge / DLQ retries work safely.
 */
export async function handler(
  event: EventBridgeEvent<string, unknown>
): Promise<ProcessEventResult> {
  return notificationEventsService.processEventBridgeEvent(
    typeof event.detail === 'object' && event.detail !== null && 'eventId' in event.detail && typeof event.detail.eventId === 'string' ? event.detail.eventId : event.id,
    event['detail-type'],
    event.detail
  );
}
