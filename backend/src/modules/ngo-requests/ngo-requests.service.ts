import { randomUUID } from 'crypto';
import { z } from 'zod';
import {
  buildAuditLogItem,
  writeAuditLogSafely,
  type AuditLogsRepository,
} from '../../shared/audit';
import { ConflictError, NotFoundError, ValidationError } from '../../shared/errors';
import {
  publishDomainEventSafely,
  type EventPublisher,
} from '../../shared/event-publisher';
import type { InventoryReadService } from '../inventory/inventory.interface';
import type {
  CreateNgoRequestInput,
  ListNgoRequestsQuery,
} from './ngo-requests.schema';
import type { NgoRequestsRepository } from './ngo-requests.repository';
import type {
  CancelNgoRequestResult,
  CreateNgoRequestResult,
  ListNgoRequestsResult,
  NgoRequestRecord,
} from './ngo-requests.types';

const cursorKeySchema = z.object({
  requestId: z.string().min(1),
  ngoId: z.string().min(1),
  requestedAt: z.string().min(1),
});

function decodeCursor(token: string, expectedNgoId: string): Record<string, unknown> {
  let parsed: unknown;
  try {
    const json = Buffer.from(token, 'base64url').toString('utf8');
    parsed = JSON.parse(json);
  } catch {
    throw new ValidationError('Invalid pagination cursor');
  }

  const result = cursorKeySchema.safeParse(parsed);
  if (!result.success || result.data.ngoId !== expectedNgoId) {
    throw new ValidationError('Invalid pagination cursor');
  }

  return result.data;
}

function encodeCursor(key: Record<string, unknown>): string {
  return Buffer.from(JSON.stringify(key), 'utf8').toString('base64url');
}

export class NgoRequestsService {
  constructor(
    private readonly repository: NgoRequestsRepository,
    private readonly inventoryService: InventoryReadService,
    private readonly eventPublisher?: EventPublisher,
    private readonly auditLogsRepository?: AuditLogsRepository
  ) {}

  async createRequest(
    ngoId: string,
    input: CreateNgoRequestInput
  ): Promise<CreateNgoRequestResult> {
    for (const item of input.requestedItems) {
      const available = await this.inventoryService.getAvailableStock(item.category);
      if (available === null) {
        throw new ValidationError(`Unknown clothing category: ${item.category}`);
      }
      if (item.quantity > available) {
        throw new ConflictError(
          `Insufficient available stock for category ${item.category}`,
          { category: item.category, requested: item.quantity, available }
        );
      }
    }

    const now = new Date().toISOString();
    const record: NgoRequestRecord = {
      requestId: `REQ-${randomUUID()}`,
      ngoId,
      requestedItems: input.requestedItems,
      urgent: input.urgent ?? false,
      ...(input.notes !== undefined ? { notes: input.notes } : {}),
      status: 'PENDING',
      requestedAt: now,
    };

    await this.repository.createRequest(record);

    await publishDomainEventSafely(this.eventPublisher, {
      detailType: 'NGO_REQUEST_SUBMITTED',
      entityId: record.requestId,
      occurredAt: now,
    });

    const auditLog = buildAuditLogItem({
      entityType: 'NGO_REQUEST',
      entityId: record.requestId,
      action: 'NGO_REQUEST_CREATED',
      actorId: ngoId,
      actorRole: 'NGO',
      metadata: {
        urgent: record.urgent,
        itemCount: record.requestedItems.length,
      },
    });
    await writeAuditLogSafely(this.auditLogsRepository, auditLog);

    return { request: record, auditLog };
  }

  async listRequestsForNgo(
    ngoId: string,
    query: ListNgoRequestsQuery
  ): Promise<ListNgoRequestsResult> {
    const exclusiveStartKey = query.nextToken
      ? decodeCursor(query.nextToken, ngoId)
      : undefined;

    const page = await this.repository.listRequestsByNgo(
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

  async getRequestForNgo(
    ngoId: string,
    requestId: string
  ): Promise<NgoRequestRecord> {
    const record = await this.repository.getRequestById(requestId);
    if (!record || record.ngoId !== ngoId) {
      throw new NotFoundError('NGO request not found');
    }
    return record;
  }

  async cancelRequestForNgo(
    ngoId: string,
    requestId: string
  ): Promise<CancelNgoRequestResult> {
    const existing = await this.repository.getRequestById(requestId);
    if (!existing || existing.ngoId !== ngoId) {
      throw new NotFoundError('NGO request not found');
    }

    if (existing.status !== 'PENDING') {
      throw new ConflictError('Only PENDING requests can be cancelled');
    }

    const cancelledAt = new Date().toISOString();
    const updated = await this.repository.cancelPendingRequest(
      requestId,
      ngoId,
      cancelledAt
    );

    const auditLog = buildAuditLogItem({
      entityType: 'NGO_REQUEST',
      entityId: updated.requestId,
      action: 'NGO_REQUEST_CANCELLED',
      actorId: ngoId,
      actorRole: 'NGO',
      metadata: {
        previousStatus: existing.status,
        newStatus: updated.status,
        cancelledAt,
      },
    });
    await writeAuditLogSafely(this.auditLogsRepository, auditLog);

    return { request: updated, auditLog };
  }
}
