import type { EventBridgeEvent } from 'aws-lambda';
import { CognitoDirectoryAdapter } from '../../shared/cognito-directory';
import { DeliveriesRepository } from '../../modules/deliveries/deliveries.repository';
import { NgoRequestsRepository } from '../../modules/ngo-requests/ngo-requests.repository';
import { NotificationEventsService } from '../../modules/notifications/notification-events.service';
import { NotificationsRepository } from '../../modules/notifications/notifications.repository';
import type { ProcessEventResult } from '../../modules/notifications/notification-events.service';

const notificationEventsService = new NotificationEventsService(
  new NotificationsRepository(),
  new NgoRequestsRepository(),
  new DeliveriesRepository(),
  new CognitoDirectoryAdapter()
);

/**
 * EventBridge consumer Lambda for domain notification events.
 * Transient DynamoDB errors propagate so EventBridge / DLQ retries work safely.
 */
export async function handler(
  event: EventBridgeEvent<string, unknown>
): Promise<ProcessEventResult> {
  return notificationEventsService.processEventBridgeEvent(
    event.id,
    event['detail-type'],
    event.detail
  );
}
