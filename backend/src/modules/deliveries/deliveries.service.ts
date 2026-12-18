import { randomUUID } from 'crypto';
import { z } from 'zod';
import {
  buildAuditLogItem,
  writeAuditLogSafely,
  type AuditLogsRepository,
} from '../../shared/audit';
import {
  ConflictError,
  ForbiddenError,
  InternalError,
  NotFoundError,
  ValidationError,
} from '../../shared/errors';
import {
  publishDomainEventSafely,
  type EventPublisher,
} from '../../shared/event-publisher';
import type { NgoRequestsRepository } from '../ngo-requests/ngo-requests.repository';
import type { ListDeliveriesQuery, ReportDiscrepancyBody } from './deliveries.schema';
import type { DeliveriesRepository } from './deliveries.repository';
import type {
  DeliveryDiscrepancyItem,
  DeliveryMutationResult,
  DeliveryRecord,
  ListDeliveriesResult,
} from './deliveries.types';
import type { InventoryDeliveryService } from './inventory-delivery.interface';

const adminCursorSchema = z.object({
  deliveryId: z.string().min(1),
});

const volunteerCursorSchema = z.object({
  deliveryId: z.string().min(1),
  assignedVolunteerId: z.string().min(1),
  createdAt: z.string().min(1),
});

const ngoCursorSchema = z.object({
  deliveryId: z.string().min(1),
  ngoId: z.string().min(1),
  createdAt: z.string().min(1),
});

function decodeCursor<T extends Record<string, unknown>>(
  token: string,
  schema: z.ZodType<T>,
  validate?: (data: T) => boolean
): Record<string, unknown> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(token, 'base64url').toString('utf8'));
  } catch {
    throw new ValidationError('Invalid pagination cursor');
  }
  const result = schema.safeParse(parsed);
  if (!result.success || (validate && !validate(result.data))) {
    throw new ValidationError('Invalid pagination cursor');
  }
  return result.data;
}

function encodeCursor(key: Record<string, unknown>): string {
  return Buffer.from(JSON.stringify(key), 'utf8').toString('base64url');
}

export class DeliveriesService {
  constructor(
    private readonly deliveriesRepository: DeliveriesRepository,
    private readonly ngoRequestsRepository: NgoRequestsRepository,
    private readonly inventoryDeliveryService?: InventoryDeliveryService,
    private readonly eventPublisher?: EventPublisher,
    private readonly auditLogsRepository?: AuditLogsRepository
  ) {}

  async createDelivery(
    adminId: string,
    requestId: string
  ): Promise<DeliveryMutationResult> {
    const request = await this.ngoRequestsRepository.getRequestById(requestId);
    if (!request) {
      throw new NotFoundError('NGO request not found');
    }

    if (
      request.status !== 'APPROVED' &&
      request.status !== 'PARTIALLY_APPROVED'
    ) {
      throw new ConflictError(
        'Deliveries can only be created for APPROVED or PARTIALLY_APPROVED requests'
      );
    }

    if (
      !request.approvedItems ||
      request.approvedItems.length === 0 ||
      !request.reservedAllocations ||
      request.reservedAllocations.length === 0
    ) {
      throw new ValidationError(
        'Approved request is missing approvedItems or reservedAllocations'
      );
    }

    const now = new Date().toISOString();
    const record: DeliveryRecord = {
      deliveryId: `DEL-${randomUUID()}`,
      requestId: request.requestId,
      ngoId: request.ngoId,
      status: 'PENDING_ASSIGNMENT',
      approvedItems: request.approvedItems,
      reservedAllocations: request.reservedAllocations,
      createdAt: now,
      updatedAt: now,
    };

    await this.deliveriesRepository.createDeliveryForRequest(record);

    const auditLog = buildAuditLogItem({
      entityType: 'DELIVERY',
      entityId: record.deliveryId,
      action: 'DELIVERY_CREATED',
      actorId: adminId,
      actorRole: 'ADMIN',
      metadata: { requestId: record.requestId, ngoId: record.ngoId },
    });

    return {
      delivery: record,
      auditLog,
      inventorySyncPending: false,
    };
  }

  async listAdminDeliveries(
    query: ListDeliveriesQuery
  ): Promise<ListDeliveriesResult> {
    const exclusiveStartKey = query.nextToken
      ? decodeCursor(query.nextToken, adminCursorSchema)
      : undefined;
    const page = await this.deliveriesRepository.listAllDeliveries(
      query.limit,
      exclusiveStartKey
    );
    return {
      items: page.items,
      ...(page.lastEvaluatedKey
        ? { nextToken: encodeCursor(page.lastEvaluatedKey) }
        : {}),
    };
  }

  async assignVolunteer(
    adminId: string,
    deliveryId: string,
    volunteerId: string
  ): Promise<DeliveryMutationResult> {
    const existing = await this.deliveriesRepository.getDeliveryById(deliveryId);
    if (!existing) {
      throw new NotFoundError('Delivery not found');
    }
    if (existing.status !== 'PENDING_ASSIGNMENT') {
      throw new ConflictError('Only PENDING_ASSIGNMENT deliveries can be assigned');
    }

    const now = new Date().toISOString();
    const updated = await this.deliveriesRepository.assignVolunteer(
      deliveryId,
      volunteerId,
      now
    );

    await publishDomainEventSafely(this.eventPublisher, {
      detailType: 'DELIVERY_ASSIGNED',
      entityId: deliveryId,
      occurredAt: now,
    });

    const auditLog = buildAuditLogItem({
      entityType: 'DELIVERY',
      entityId: deliveryId,
      action: 'DELIVERY_ASSIGNED',
      actorId: adminId,
      actorRole: 'ADMIN',
      metadata: { volunteerId },
    });

    return {
      delivery: updated,
      auditLog,
      inventorySyncPending: false,
    };
  }

  async listVolunteerDeliveries(
    volunteerId: string,
    query: ListDeliveriesQuery
  ): Promise<ListDeliveriesResult> {
    const exclusiveStartKey = query.nextToken
      ? decodeCursor(query.nextToken, volunteerCursorSchema, (data) => data.assignedVolunteerId === volunteerId)
      : undefined;
    const page = await this.deliveriesRepository.listByVolunteer(
      volunteerId,
      query.limit,
      exclusiveStartKey
    );
    return {
      items: page.items,
      ...(page.lastEvaluatedKey
        ? { nextToken: encodeCursor(page.lastEvaluatedKey) }
        : {}),
    };
  }

  async pickupDelivery(
    volunteerId: string,
    deliveryId: string
  ): Promise<DeliveryMutationResult> {
    const existing = await this.deliveriesRepository.getDeliveryById(deliveryId);
    if (!existing) {
      throw new NotFoundError('Delivery not found');
    }
    if (existing.assignedVolunteerId !== volunteerId) {
      throw new ForbiddenError('You are not assigned to this delivery');
    }
    if (existing.status !== 'ASSIGNED') {
      throw new ConflictError('Only ASSIGNED deliveries can be picked up');
    }

    if (!this.inventoryDeliveryService) {
      throw new InternalError('Inventory delivery service is not configured');
    }

    await this.inventoryDeliveryService.markPickedUp(
      existing.reservedAllocations,
      deliveryId
    );

    const now = new Date().toISOString();
    const updated = await this.deliveriesRepository.markPickedUp(
      deliveryId,
      volunteerId,
      now
    );

    await publishDomainEventSafely(this.eventPublisher, {
      detailType: 'DELIVERY_PICKED_UP',
      entityId: deliveryId,
      occurredAt: now,
    });

    const auditLog = buildAuditLogItem({
      entityType: 'DELIVERY',
      entityId: deliveryId,
      action: 'DELIVERY_PICKED_UP',
      actorId: volunteerId,
      actorRole: 'VOLUNTEER',
      metadata: { inventorySyncPending: false },
    });

    await writeAuditLogSafely(this.auditLogsRepository, auditLog);

    return { delivery: updated, auditLog, inventorySyncPending: false };
  }

  async dispatchDelivery(
    volunteerId: string,
    deliveryId: string
  ): Promise<DeliveryMutationResult> {
    const existing = await this.deliveriesRepository.getDeliveryById(deliveryId);
    if (!existing) {
      throw new NotFoundError('Delivery not found');
    }
    if (existing.assignedVolunteerId !== volunteerId) {
      throw new ForbiddenError('You are not assigned to this delivery');
    }
    if (existing.status !== 'PICKED_UP') {
      throw new ConflictError('Only PICKED_UP deliveries can be dispatched');
    }

    if (!this.inventoryDeliveryService) {
      throw new InternalError('Inventory delivery service is not configured');
    }

    await this.inventoryDeliveryService.markInTransit(
      existing.reservedAllocations,
      deliveryId
    );

    const now = new Date().toISOString();
    const updated = await this.deliveriesRepository.markInTransit(
      deliveryId,
      volunteerId,
      now
    );

    await publishDomainEventSafely(this.eventPublisher, {
      detailType: 'DELIVERY_DISPATCHED',
      entityId: deliveryId,
      occurredAt: now,
    });

    const auditLog = buildAuditLogItem({
      entityType: 'DELIVERY',
      entityId: deliveryId,
      action: 'DELIVERY_DISPATCHED',
      actorId: volunteerId,
      actorRole: 'VOLUNTEER',
      metadata: { inventorySyncPending: false },
    });

    await writeAuditLogSafely(this.auditLogsRepository, auditLog);

    return { delivery: updated, auditLog, inventorySyncPending: false };
  }

  async listNgoDeliveries(
    ngoId: string,
    query: ListDeliveriesQuery
  ): Promise<ListDeliveriesResult> {
    const exclusiveStartKey = query.nextToken
      ? decodeCursor(query.nextToken, ngoCursorSchema, (data) => data.ngoId === ngoId)
      : undefined;
    const page = await this.deliveriesRepository.listByNgo(
      ngoId,
      query.limit,
      exclusiveStartKey
    );
    return {
      items: page.items,
      ...(page.lastEvaluatedKey
        ? { nextToken: encodeCursor(page.lastEvaluatedKey) }
        : {}),
    };
  }

  async getNgoDelivery(
    ngoId: string,
    deliveryId: string
  ): Promise<DeliveryRecord> {
    const record = await this.deliveriesRepository.getDeliveryById(deliveryId);
    if (!record || record.ngoId !== ngoId) {
      throw new NotFoundError('Delivery not found');
    }
    return record;
  }

  async confirmDelivery(
    ngoId: string,
    deliveryId: string
  ): Promise<DeliveryMutationResult> {
    const existing = await this.deliveriesRepository.getDeliveryById(deliveryId);
    if (!existing || existing.ngoId !== ngoId) {
      throw new NotFoundError('Delivery not found');
    }
    if (existing.status !== 'IN_TRANSIT') {
      throw new ConflictError('Only IN_TRANSIT deliveries can be confirmed');
    }

    if (!this.inventoryDeliveryService) {
      throw new InternalError('Inventory delivery service is not configured');
    }

    await this.inventoryDeliveryService.confirmDelivered(
      existing.reservedAllocations,
      deliveryId
    );

    const now = new Date().toISOString();
    const updated = await this.deliveriesRepository.markDelivered(
      deliveryId,
      ngoId,
      now
    );

    await publishDomainEventSafely(this.eventPublisher, {
      detailType: 'DELIVERY_CONFIRMED',
      entityId: deliveryId,
      occurredAt: now,
    });

    const auditLog = buildAuditLogItem({
      entityType: 'DELIVERY',
      entityId: deliveryId,
      action: 'DELIVERY_CONFIRMED',
      actorId: ngoId,
      actorRole: 'NGO',
      metadata: { inventorySyncPending: false },
    });

    await writeAuditLogSafely(this.auditLogsRepository, auditLog);

    return { delivery: updated, auditLog, inventorySyncPending: false };
  }

  async reportDiscrepancy(
    ngoId: string,
    deliveryId: string,
    body: ReportDiscrepancyBody
  ): Promise<DeliveryMutationResult> {
    const existing = await this.deliveriesRepository.getDeliveryById(deliveryId);
    if (!existing || existing.ngoId !== ngoId) {
      throw new NotFoundError('Delivery not found');
    }
    if (existing.status !== 'IN_TRANSIT') {
      throw new ConflictError(
        'Discrepancies can only be reported for IN_TRANSIT deliveries'
      );
    }

    const reservedMap = new Map<string, number>();
    for (const alloc of existing.reservedAllocations) {
      const key = `${alloc.locationId}#${alloc.category}`;
      if (reservedMap.has(key)) {
        throw new ValidationError(
          `Duplicate reserved allocation for ${alloc.locationId} / ${alloc.category}`
        );
      }
      reservedMap.set(key, alloc.quantity);
    }

    const seenKeys = new Set<string>();
    const discrepancyItems: DeliveryDiscrepancyItem[] = body.items.map((item) => {
      const key = `${item.locationId}#${item.category}`;
      if (seenKeys.has(key)) {
        throw new ValidationError(
          `Duplicate discrepancy item for ${item.locationId} / ${item.category}`
        );
      }
      seenKeys.add(key);

      const expected = reservedMap.get(key);
      if (expected === undefined) {
        throw new ValidationError(
          `Allocation ${item.locationId} / ${item.category} is not part of this delivery`
        );
      }
      if (item.receivedQuantity + item.missingQuantity !== expected) {
        throw new ValidationError(
          `Received (${item.receivedQuantity}) + missing (${item.missingQuantity}) must equal expected (${expected}) for ${item.locationId} / ${item.category}`
        );
      }

      return {
        locationId: item.locationId,
        category: item.category,
        expectedQuantity: expected,
        receivedQuantity: item.receivedQuantity,
        missingQuantity: item.missingQuantity,
        ...(item.notes ? { notes: item.notes } : {}),
      };
    });

    if (seenKeys.size !== reservedMap.size) {
      throw new ValidationError(
        'Every reserved allocation must be accounted for in discrepancy items'
      );
    }

    if (!this.inventoryDeliveryService) {
      throw new InternalError('Inventory delivery service is not configured');
    }

    await this.inventoryDeliveryService.recordDiscrepancy(
      existing.reservedAllocations,
      discrepancyItems,
      deliveryId
    );

    const now = new Date().toISOString();
    const updated = await this.deliveriesRepository.markDiscrepancy(
      deliveryId,
      ngoId,
      {
        reason: body.reason,
        items: discrepancyItems,
        reportedAt: now,
        reportedBy: ngoId,
      },
      now
    );

    await publishDomainEventSafely(this.eventPublisher, {
      detailType: 'DELIVERY_DISCREPANCY_REPORTED',
      entityId: deliveryId,
      occurredAt: now,
    });

    const auditLog = buildAuditLogItem({
      entityType: 'DELIVERY',
      entityId: deliveryId,
      action: 'DELIVERY_DISCREPANCY_REPORTED',
      actorId: ngoId,
      actorRole: 'NGO',
      metadata: { reason: body.reason, inventorySyncPending: false },
    });

    await writeAuditLogSafely(this.auditLogsRepository, auditLog);

    return { delivery: updated, auditLog, inventorySyncPending: false };
  }
}
