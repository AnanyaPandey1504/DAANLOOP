import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { requireRole } from '../../shared/auth';
import { errorResponse, successResponse } from '../../shared/response';
import { DynamoDBInventoryRepository } from '../../repositories/dynamodbInventoryRepository';
import { InventoryService } from '../../services/inventoryService';

const inventoryService = new InventoryService(new DynamoDBInventoryRepository());

/**
 * GET /v1/ngos/inventory
 * Returns verified AVAILABLE inventory aggregated by category for NGOs.
 */
export async function handler(
  event: APIGatewayProxyEvent
): Promise<APIGatewayProxyResult> {
  try {
    requireRole(event, ['NGO']);
    const records = await inventoryService.getInventory({ status: 'AVAILABLE' });

    const byCategory = new Map<string, number>();
    for (const rec of records) {
      if (rec.status === 'AVAILABLE' && rec.quantity > 0) {
        byCategory.set(
          rec.category,
          (byCategory.get(rec.category) ?? 0) + rec.quantity
        );
      }
    }

    const items = Array.from(byCategory.entries())
      .map(([category, availableQuantity]) => ({ category, availableQuantity }))
      .sort((a, b) => a.category.localeCompare(b.category));

    return successResponse(items, 200);
  } catch (err) {
    return errorResponse(err);
  }
}
