import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { requireRole } from '../../../shared/auth';
import { CognitoDirectoryAdapter } from '../../../shared/cognito-directory';
import { errorResponse, successResponse } from '../../../shared/response';
import { DynamoDBInventoryRepository } from '../../../repositories/dynamodbInventoryRepository';
import { InventoryService } from '../../../services/inventoryService';
import { AdminDashboardRepository } from '../../../modules/admin/dashboard/dashboard.repository';
import { AdminDashboardService } from '../../../modules/admin/dashboard/dashboard.service';
import { InventoryMetricsAdapter } from '../../../modules/admin/dashboard/inventory-metrics.adapter';

const inventoryService = new InventoryService(new DynamoDBInventoryRepository());
const dashboardService = new AdminDashboardService(
  new AdminDashboardRepository(),
  undefined,
  new InventoryMetricsAdapter(inventoryService),
  new CognitoDirectoryAdapter()
);

/**
 * GET /v1/admin/dashboard
 * Returns aggregated platform metrics for ADMIN users.
 */
export async function handler(
  event: APIGatewayProxyEvent
): Promise<APIGatewayProxyResult> {
  try {
    requireRole(event, ['ADMIN']);
    const summary = await dashboardService.getSummary();
    return successResponse(summary, 200);
  } catch (err) {
    return errorResponse(err);
  }
}
