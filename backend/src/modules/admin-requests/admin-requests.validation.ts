import { ValidationError } from '../../shared/errors';
import type { RequestedClothingItem } from '../ngo-requests/ngo-requests.types';
import type {
  AdminApprovalInput,
  ApprovalType,
  ValidatedApprovalPlan,
} from './admin-requests.types';

/**
 * Validates Admin approval items and location-wise allocations against the
 * original NGO requestedItems, and determines APPROVED vs PARTIALLY_APPROVED.
 */
export function validateAdminApproval(
  requestedItems: RequestedClothingItem[],
  input: AdminApprovalInput
): ValidatedApprovalPlan {
  if (requestedItems.length === 0) {
    throw new ValidationError('NGO request has no requested items to approve');
  }

  const requestedMap = new Map<string, number>();
  for (const item of requestedItems) {
    requestedMap.set(item.category, item.quantity);
  }

  const approvedMap = new Map<string, number>();
  for (const item of input.approvedItems) {
    if (approvedMap.has(item.category)) {
      throw new ValidationError(`Duplicate approved category: ${item.category}`);
    }
    const requestedQty = requestedMap.get(item.category);
    if (requestedQty === undefined) {
      throw new ValidationError(
        `Category ${item.category} was not requested by the NGO`
      );
    }
    if (item.quantity <= 0 || !Number.isInteger(item.quantity)) {
      throw new ValidationError(
        `Approved quantity for ${item.category} must be a positive integer`
      );
    }
    if (item.quantity > requestedQty) {
      throw new ValidationError(
        `Approved quantity (${item.quantity}) for ${item.category} exceeds requested quantity (${requestedQty})`
      );
    }
    approvedMap.set(item.category, item.quantity);
  }

  const allocationTotals = new Map<string, number>();
  for (const alloc of input.allocations) {
    if (!approvedMap.has(alloc.category)) {
      throw new ValidationError(
        `Allocation category ${alloc.category} is not in approvedItems`
      );
    }
    allocationTotals.set(
      alloc.category,
      (allocationTotals.get(alloc.category) ?? 0) + alloc.quantity
    );
  }

  for (const [category, approvedQty] of approvedMap.entries()) {
    const allocatedQty = allocationTotals.get(category) ?? 0;
    if (allocatedQty !== approvedQty) {
      throw new ValidationError(
        `Allocation total (${allocatedQty}) for ${category} does not match approved quantity (${approvedQty})`
      );
    }
  }

  const isFullApproval =
    approvedMap.size === requestedMap.size &&
    requestedItems.every(
      (reqItem) => approvedMap.get(reqItem.category) === reqItem.quantity
    );

  const approvalType: ApprovalType = isFullApproval
    ? 'APPROVED'
    : 'PARTIALLY_APPROVED';

  return {
    approvalType,
    approvedItems: input.approvedItems,
    allocations: input.allocations,
  };
}
