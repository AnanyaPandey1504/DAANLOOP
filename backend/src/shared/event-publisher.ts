import {
  EventBridgeClient,
  PutEventsCommand,
} from '@aws-sdk/client-eventbridge';
import type { NotificationEventType } from '../modules/notifications/notifications.types';
import { getEnv, requireEnv } from './env';

export interface DomainEvent {
  detailType: NotificationEventType;
  entityId: string;
  occurredAt: string;
  metadata?: Record<string, unknown>;
}

export interface EventPublisher {
  publish(event: DomainEvent): Promise<void>;
}

export class EventBridgePublisher implements EventPublisher {
  private readonly client: EventBridgeClient;

  constructor(client?: EventBridgeClient) {
    this.client = client ?? new EventBridgeClient({ region: getEnv().AWS_REGION });
  }

  async publish(event: DomainEvent): Promise<void> {
    const eventBusName = requireEnv('EVENT_BUS_NAME');

    const result = await this.client.send(
      new PutEventsCommand({
        Entries: [
          {
            EventBusName: eventBusName,
            Source: 'daanloop.backend',
            DetailType: event.detailType,
            Time: new Date(event.occurredAt),
            Detail: JSON.stringify({
              entityId: event.entityId,
              occurredAt: event.occurredAt,
              ...(event.metadata ? { metadata: event.metadata } : {}),
            }),
          },
        ],
      })
    );

    if ((result.FailedEntryCount ?? 0) > 0) {
      const firstError = result.Entries?.[0];
      throw new Error(
        `EventBridge PutEvents failed: ${firstError?.ErrorCode ?? 'UNKNOWN'} - ${firstError?.ErrorMessage ?? 'Entry rejected'}`
      );
    }
  }
}

/**
 * Publishes a domain event after a business write has already committed.
 * Logs failures without failing the committed business operation, preventing
 * client retries from hitting 409 conflicts. (A transactional outbox is required
 * for guaranteed at-least-once delivery.)
 */
export async function publishDomainEventSafely(
  publisher: EventPublisher | undefined,
  event: DomainEvent
): Promise<void> {
  if (!publisher) {
    return;
  }
  try {
    await publisher.publish(event);
  } catch (err) {
    console.error('Post-commit EventBridge publish failed:', {
      detailType: event.detailType,
      entityId: event.entityId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
