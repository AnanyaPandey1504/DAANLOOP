import {
  ConditionalCheckFailedException,
  TransactionCanceledException,
} from '@aws-sdk/client-dynamodb';
import { ConflictError } from '../../shared/errors';
import type { InventoryService } from '../../services/inventoryService';
import type { StockAllocation } from './admin-requests.types';
import type { InventoryReservationService } from './inventory-reservation.interface';

const RECOGNIZED_CANCELLATION_CODES = new Set([
  'ConditionalCheckFailed',
  'TransactionConflict',
]);

const KNOWN_CONFLICT_PHRASES = [
  'insufficient available stock',
  'insufficient stock',
  'different allocations',
  'already reserved',
];

/**
 * Thin adapter bridging Member 2's InventoryService.reserveStock()
 * into Member 3's InventoryReservationService contract.
 */
export class InventoryReservationAdapter implements InventoryReservationService {
  constructor(private readonly inventoryService: InventoryService) {}

  async reserveStock(
    allocations: StockAllocation[],
    requestId: string
  ): Promise<StockAllocation[]> {
    try {
      return await this.inventoryService.reserveStock(allocations, requestId);
    } catch (err) {
      if (err instanceof ConditionalCheckFailedException) {
        throw new ConflictError(
          'Inventory reservation conflict; please verify available stock and retry'
        );
      }

      if (err instanceof TransactionCanceledException) {
        const hasConflictReason = (err.CancellationReasons ?? []).some(
          (reason) =>
            reason.Code !== undefined &&
            RECOGNIZED_CANCELLATION_CODES.has(reason.Code)
        );
        if (hasConflictReason) {
          throw new ConflictError(
            'Inventory reservation conflict; please verify available stock and retry'
          );
        }
        throw err;
      }

      if (err instanceof Error) {
        const msg = err.message.toLowerCase();
        if (KNOWN_CONFLICT_PHRASES.some((phrase) => msg.includes(phrase))) {
          throw new ConflictError(err.message);
        }
      }

      throw err;
    }
  }
}
