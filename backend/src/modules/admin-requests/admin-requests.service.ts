import { buildAuditLogItem, type AuditLogEntry } from '../../shared/audit';
import { ConflictError, InternalError, NotFoundError } from '../../shared/errors';
import type { NgoRequestsRepository } from '../ngo-requests/ngo-requests.repository';
import type { NgoRequestRecord } from '../ngo-requests/ngo-requests.types';
import type {
  AdminApprovalInput,
  ApprovedItem,
  StockAllocation,
} from './admin-requests.types';
import { validateAdminApproval } from './admin-requests.validation';
import type { InventoryReservationService } from './inventory-reservation.interface';

export interface RejectNgoRequestResult {
  request: NgoRequestRecord;
  auditLog: AuditLogEntry;
}

export interface ApproveNgoRequestResult {
  request: NgoRequestRecord;
  auditLog: AuditLogEntry;
}

function validateReservedAllocations(
  approvedItems: ApprovedItem[],
  reserved: StockAllocation[]
): void {
  const approvedMap = new Map<string, number>();
  for (const item of approvedItems) {
    approvedMap.set(item.category, item.quantity);
  }

  const reservedTotals = new Map<string, number>();
  for (const alloc of reserved) {
    if (!alloc.locationId || alloc.locationId.trim().length === 0) {
      throw new InternalError(
        'Inventory reservation returned an allocation with missing locationId; reconciliation required'
      );
    }
    if (!Number.isInteger(alloc.quantity) || alloc.quantity <= 0) {
      throw new InternalError(
        `Inventory reservation returned invalid quantity for ${alloc.category}; reconciliation required`
      );
    }
    if (!approvedMap.has(alloc.category)) {
      throw new InternalError(
        `Inventory reservation returned unapproved category ${alloc.category}; reconciliation required`
      );
    }
    reservedTotals.set(
      alloc.category,
      (reservedTotals.get(alloc.category) ?? 0) + alloc.quantity
    );
  }

  for (const [category, approvedQty] of approvedMap.entries()) {
    const reservedQty = reservedTotals.get(category) ?? 0;
    if (reservedQty !== approvedQty) {
      throw new InternalError(
        `Inventory reservation total (${reservedQty}) for ${category} does not match approved quantity (${approvedQty}); reconciliation required`
      );
    }
  }
}

export class AdminRequestsService {
  constructor(
    private readonly ngoRequestsRepository: NgoRequestsRepository,
    private readonly inventoryReservationService?: InventoryReservationService
  ) {}

  async rejectRequest(
    adminId: string,
    requestId: string,
    reason: string
  ): Promise<RejectNgoRequestResult> {
    const existing = await this.ngoRequestsRepository.getRequestById(requestId);
    if (!existing) {
      throw new NotFoundError('NGO request not found');
    }

    if (existing.status !== 'PENDING') {
      throw new ConflictError('Only PENDING requests can be rejected');
    }

    const rejectedAt = new Date().toISOString();
    const updated = await this.ngoRequestsRepository.rejectPendingRequest(
      requestId,
      reason,
      adminId,
      rejectedAt
    );

    // Audit record built using shared helper; DynamoDB persistence is pending team coordination.
    const auditLog = buildAuditLogItem({
      entityType: 'NGO_REQUEST',
      entityId: updated.requestId,
      action: 'NGO_REQUEST_REJECTED',
      actorId: adminId,
      actorRole: 'ADMIN',
      metadata: {
        previousStatus: existing.status,
        newStatus: updated.status,
        rejectionReason: reason,
        rejectedAt,
      },
    });

    return { request: updated, auditLog };
  }

  async approveRequest(
    adminId: string,
    requestId: string,
    input: AdminApprovalInput
  ): Promise<ApproveNgoRequestResult> {
    const existing = await this.ngoRequestsRepository.getRequestById(requestId);
    if (!existing) {
      throw new NotFoundError('NGO request not found');
    }

    if (existing.status !== 'PENDING') {
      throw new ConflictError('Only PENDING requests can be approved');
    }

    const plan = validateAdminApproval(existing.requestedItems, input);

    if (!this.inventoryReservationService) {
      throw new InternalError(
        'Inventory reservation service is not configured; request remains PENDING'
      );
    }

    // Reuse the same requestId and identical allocations so retries are idempotent.
    const reservedAllocations =
      await this.inventoryReservationService.reserveStock(
        plan.allocations,
        requestId
      );

    validateReservedAllocations(plan.approvedItems, reservedAllocations);

    const approvedAt = new Date().toISOString();
    const updated = await this.ngoRequestsRepository.approvePendingRequest({
      requestId,
      status: plan.approvalType,
      approvedItems: plan.approvedItems,
      reservedAllocations,
      approvedAt,
      approvedBy: adminId,
    });

    // Audit record built using shared helper; DynamoDB persistence is pending team coordination.
    const auditLog = buildAuditLogItem({
      entityType: 'NGO_REQUEST',
      entityId: updated.requestId,
      action:
        plan.approvalType === 'APPROVED'
          ? 'NGO_REQUEST_APPROVED'
          : 'NGO_REQUEST_PARTIALLY_APPROVED',
      actorId: adminId,
      actorRole: 'ADMIN',
      metadata: {
        previousStatus: existing.status,
        newStatus: updated.status,
        approvedItems: plan.approvedItems,
        reservedAllocations,
        approvedAt,
      },
    });

    return { request: updated, auditLog };
  }
}
