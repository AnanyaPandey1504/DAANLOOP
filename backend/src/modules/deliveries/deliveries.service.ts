import { randomUUID } from 'crypto';
import { buildAuditLogItem } from '../../shared/audit';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../../shared/errors';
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

function decodeCursor(token: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(Buffer.from(token, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Invalid cursor');
    }
    return parsed as Record<string, unknown>;
  } catch {
    throw new ValidationError('Invalid pagination cursor');
  }
}

function encodeCursor(key: Record<string, unknown>): string {
  return Buffer.from(JSON.stringify(key), 'utf8').toString('base64url');
}

export class DeliveriesService {
  constructor(
    private readonly deliveriesRepository: DeliveriesRepository,
    private readonly ngoRequestsRepository: NgoRequestsRepository,
    private readonly inventoryDeliveryService?: InventoryDeliveryService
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
      ? decodeCursor(query.nextToken)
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
      ? decodeCursor(query.nextToken)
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

    const now = new Date().toISOString();
    const updated = await this.deliveriesRepository.markPickedUp(
      deliveryId,
      volunteerId,
      now
    );

    let inventorySyncPending = true;
    if (this.inventoryDeliveryService) {
      await this.inventoryDeliveryService.markPickedUp(
        updated.reservedAllocations,
        deliveryId
      );
      inventorySyncPending = false;
    }

    const auditLog = buildAuditLogItem({
      entityType: 'DELIVERY',
      entityId: deliveryId,
      action: 'DELIVERY_PICKED_UP',
      actorId: volunteerId,
      actorRole: 'VOLUNTEER',
      metadata: { inventorySyncPending },
    });

    return { delivery: updated, auditLog, inventorySyncPending };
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

    const now = new Date().toISOString();
    const updated = await this.deliveriesRepository.markInTransit(
      deliveryId,
      volunteerId,
      now
    );

    let inventorySyncPending = true;
    if (this.inventoryDeliveryService) {
      await this.inventoryDeliveryService.markInTransit(
        updated.reservedAllocations,
        deliveryId
      );
      inventorySyncPending = false;
    }

    const auditLog = buildAuditLogItem({
      entityType: 'DELIVERY',
      entityId: deliveryId,
      action: 'DELIVERY_DISPATCHED',
      actorId: volunteerId,
      actorRole: 'VOLUNTEER',
      metadata: { inventorySyncPending },
    });

    return { delivery: updated, auditLog, inventorySyncPending };
  }

  async listNgoDeliveries(
    ngoId: string,
    query: ListDeliveriesQuery
  ): Promise<ListDeliveriesResult> {
    const exclusiveStartKey = query.nextToken
      ? decodeCursor(query.nextToken)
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

    const now = new Date().toISOString();
    const updated = await this.deliveriesRepository.markDelivered(
      deliveryId,
      ngoId,
      now
    );

    let inventorySyncPending = true;
    if (this.inventoryDeliveryService) {
      await this.inventoryDeliveryService.confirmDelivered(
        updated.reservedAllocations,
        deliveryId
      );
      inventorySyncPending = false;
    }

    const auditLog = buildAuditLogItem({
      entityType: 'DELIVERY',
      entityId: deliveryId,
      action: 'DELIVERY_CONFIRMED',
      actorId: ngoId,
      actorRole: 'NGO',
      metadata: { inventorySyncPending },
    });

    return { delivery: updated, auditLog, inventorySyncPending };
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

    const approvedMap = new Map<string, number>();
    for (const item of existing.approvedItems) {
      approvedMap.set(item.category, item.quantity);
    }

    const discrepancyItems: DeliveryDiscrepancyItem[] = body.items.map((item) => {
      const expected = approvedMap.get(item.category);
      if (expected === undefined) {
        throw new ValidationError(
          `Category ${item.category} is not part of this delivery`
        );
      }
      if (item.receivedQuantity > expected) {
        throw new ValidationError(
          `Received quantity (${item.receivedQuantity}) for ${item.category} cannot exceed approved quantity (${expected})`
        );
      }
      return {
        category: item.category,
        expectedQuantity: expected,
        receivedQuantity: item.receivedQuantity,
        ...(item.notes ? { notes: item.notes } : {}),
      };
    });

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

    let inventorySyncPending = true;
    if (this.inventoryDeliveryService) {
      await this.inventoryDeliveryService.recordDiscrepancy(
        updated.reservedAllocations,
        discrepancyItems,
        deliveryId
      );
      inventorySyncPending = false;
    }

    const auditLog = buildAuditLogItem({
      entityType: 'DELIVERY',
      entityId: deliveryId,
      action: 'DELIVERY_DISCREPANCY_REPORTED',
      actorId: ngoId,
      actorRole: 'NGO',
      metadata: { reason: body.reason, inventorySyncPending },
    });

    return { delivery: updated, auditLog, inventorySyncPending };
  }
}
