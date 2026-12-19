import { randomUUID } from 'crypto';
import type { DeliveriesRepository } from '../deliveries/deliveries.repository';
import type { NgoRequestsRepository } from '../ngo-requests/ngo-requests.repository';
import {
  domainNotificationEventDetailSchema,
  notificationEventTypeSchema,
} from './notifications.schema';
import type { NotificationsRepository } from './notifications.repository';
import type {
  AdminRecipientResolver,
  NotificationEventType,
  NotificationRecipientRole,
  NotificationRecord,
  RelatedEntityType,
} from './notifications.types';

export interface ProcessEventResult {
  processed: boolean;
  createdCount: number;
  reason?: string;
}

interface ResolvedRecipient {
  userId: string;
  role: NotificationRecipientRole;
  title: string;
  message: string;
  relatedEntityType: RelatedEntityType;
}

export class NotificationEventsService {
  constructor(
    private readonly notificationsRepository: NotificationsRepository,
    private readonly ngoRequestsRepository: NgoRequestsRepository,
    private readonly deliveriesRepository: DeliveriesRepository,
    private readonly adminRecipientResolver?: AdminRecipientResolver
  ) {}

  async processEventBridgeEvent(
    eventId: string,
    detailType: string,
    rawDetail: unknown
  ): Promise<ProcessEventResult> {
    const parsedType = notificationEventTypeSchema.safeParse(detailType);
    if (!parsedType.success) {
      console.info('Ignoring unknown notification event type:', detailType);
      return {
        processed: false,
        createdCount: 0,
        reason: `Unknown event type: ${detailType}`,
      };
    }

    const parsedDetail =
      domainNotificationEventDetailSchema.safeParse(rawDetail);
    if (!parsedDetail.success) {
      console.warn(
        'Invalid notification event detail payload:',
        parsedDetail.error.flatten()
      );
      return {
        processed: false,
        createdCount: 0,
        reason: 'Invalid event detail payload',
      };
    }

    const eventType = parsedType.data;
    const { entityId, occurredAt } = parsedDetail.data;
    const recipients = await this.resolveRecipients(eventType, entityId, parsedDetail.data.metadata);

    let createdCount = 0;
    const createdAt = occurredAt ?? new Date().toISOString();

    for (const recipient of recipients) {
      const notificationId = `NTF-${randomUUID()}`;
      const record: NotificationRecord = {
        recipientUserId: recipient.userId,
        sk: `${createdAt}#${notificationId}`,
        notificationId,
        recipientRole: recipient.role,
        eventType,
        title: recipient.title,
        message: recipient.message,
        relatedEntityType: recipient.relatedEntityType,
        relatedEntityId: entityId,
        deduplicationKey: `${eventId}#${recipient.userId}`,
        isRead: false,
        createdAt,
      };

      const created =
        await this.notificationsRepository.createNotificationIdempotent(
          record,
          eventId
        );
      if (created) {
        createdCount += 1;
      }
    }

    return { processed: true, createdCount };
  }

  private async resolveRecipients(
    eventType: NotificationEventType,
    entityId: string,
    metadata?: Record<string, unknown>
  ): Promise<ResolvedRecipient[]> {
    switch (eventType) {
      case 'DONATION_SUBMITTED': {
        const volunteers = await this.adminRecipientResolver?.getVolunteerUserIds?.() ?? [];
        return volunteers.map((userId) => ({ userId, role: 'VOLUNTEER', title: 'New donation', message: 'Donation ' + entityId + ' is ready for collection.', relatedEntityType: 'DONATION' }));
      }
      case 'BATCH_ASSIGNED': {
        if (typeof metadata?.volunteerId !== 'string') return [];
        return [{ userId: metadata.volunteerId, role: 'VOLUNTEER', title: 'Collection batch assigned', message: 'Collection batch ' + entityId + ' has been assigned to you.', relatedEntityType: 'COLLECTION_BATCH' }];
      }
      case 'BATCH_CANCELLED': {
        if (typeof metadata?.volunteerId !== 'string') return [];
        return [{ userId: metadata.volunteerId, role: 'VOLUNTEER', title: 'Collection batch cancelled', message: 'Collection batch ' + entityId + ' has been cancelled.', relatedEntityType: 'COLLECTION_BATCH' }];
      }
      case 'BATCH_VERIFIED': {
        const admins = await this.adminRecipientResolver?.getAdminUserIds() ?? [];
        return admins.map((userId) => ({ userId, role: 'ADMIN', title: 'Stock verified', message: 'Collection batch ' + entityId + ' has been verified.', relatedEntityType: 'COLLECTION_BATCH' }));
      }
      case 'NGO_REQUEST_SUBMITTED': {
        if (!this.adminRecipientResolver) {
          return [];
        }
        const adminIds = await this.adminRecipientResolver.getAdminUserIds();
        return adminIds.map((userId) => ({
          userId,
          role: 'ADMIN',
          title: 'New NGO Stock Request',
          message: `NGO request ${entityId} has been submitted for review.`,
          relatedEntityType: 'NGO_REQUEST',
        }));
      }

      case 'NGO_REQUEST_APPROVED':
      case 'NGO_REQUEST_PARTIALLY_APPROVED':
      case 'NGO_REQUEST_REJECTED': {
        const request = await this.ngoRequestsRepository.getRequestById(entityId);
        if (!request) {
          return [];
        }
        const label =
          eventType === 'NGO_REQUEST_APPROVED'
            ? 'approved'
            : eventType === 'NGO_REQUEST_PARTIALLY_APPROVED'
              ? 'partially approved'
              : 'rejected';
        return [
          {
            userId: request.ngoId,
            role: 'NGO',
            title: `Stock Request ${label.toUpperCase()}`,
            message: `Your stock request ${entityId} has been ${label}.`,
            relatedEntityType: 'NGO_REQUEST',
          },
        ];
      }

      case 'DELIVERY_ASSIGNED': {
        const delivery = await this.deliveriesRepository.getDeliveryById(entityId);
        if (!delivery || !delivery.assignedVolunteerId) {
          return [];
        }
        return [
          {
            userId: delivery.assignedVolunteerId,
            role: 'VOLUNTEER',
            title: 'New Delivery Assigned',
            message: `You have been assigned delivery ${entityId}.`,
            relatedEntityType: 'DELIVERY',
          },
        ];
      }

      case 'DELIVERY_PICKED_UP':
      case 'DELIVERY_DISPATCHED': {
        const delivery = await this.deliveriesRepository.getDeliveryById(entityId);
        if (!delivery) {
          return [];
        }
        const statusText =
          eventType === 'DELIVERY_PICKED_UP' ? 'picked up' : 'dispatched';
        return [
          {
            userId: delivery.ngoId,
            role: 'NGO',
            title: `Delivery ${statusText.toUpperCase()}`,
            message: `Delivery ${entityId} has been ${statusText}.`,
            relatedEntityType: 'DELIVERY',
          },
        ];
      }

      case 'DELIVERY_CONFIRMED':
      case 'DELIVERY_DISCREPANCY_REPORTED': {
        const isDiscrepancy = eventType === 'DELIVERY_DISCREPANCY_REPORTED';
        const recipients: ResolvedRecipient[] = [];
        if (this.adminRecipientResolver) {
          const adminIds = await this.adminRecipientResolver.getAdminUserIds();
          recipients.push(
            ...adminIds.map((userId): ResolvedRecipient => ({
              userId,
              role: 'ADMIN',
              title: isDiscrepancy
                ? 'Delivery Discrepancy Reported'
                : 'Delivery Confirmed',
              message: isDiscrepancy
                ? `NGO reported a discrepancy for delivery ${entityId}.`
                : `NGO confirmed receipt of delivery ${entityId}.`,
              relatedEntityType: 'DELIVERY',
            }))
          );
        }
        if (!isDiscrepancy) {
          const delivery = await this.deliveriesRepository.getDeliveryById(entityId);
          if (delivery?.assignedVolunteerId) {
            recipients.push({
              userId: delivery.assignedVolunteerId,
              role: 'VOLUNTEER',
              title: 'Delivery Confirmed',
              message: `NGO confirmed receipt of delivery ${entityId}.`,
              relatedEntityType: 'DELIVERY',
            });
          }
        }
        return recipients;
      }
    }
  }
}
