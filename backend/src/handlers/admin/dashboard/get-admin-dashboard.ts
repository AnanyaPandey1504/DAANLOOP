import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { requireRole } from '../../../shared/auth';
import { errorResponse, successResponse } from '../../../shared/response';
import { AdminDashboardRepository } from '../../../modules/admin/dashboard/dashboard.repository';
import { AdminDashboardService } from '../../../modules/admin/dashboard/dashboard.service';

const dashboardService = new AdminDashboardService(
  new AdminDashboardRepository()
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
