import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { requireRole } from '../../../shared/auth';
import { errorResponse, successResponse } from '../../../shared/response';
import { validateWithSchema } from '../../../shared/validation';
import { listAdminDonationsQuerySchema } from '../../../modules/admin/donations/admin-donations.schema';
import { AdminDonationsService } from '../../../modules/admin/donations/admin-donations.service';

import { DynamoAdminDonationsReader } from '../../../modules/admin/donations/donation-reader';

const adminDonationsService = new AdminDonationsService(new DynamoAdminDonationsReader());

/**
 * GET /v1/admin/donations
 * Lists sanitized donation summaries for ADMIN users.
 */
export async function handler(
  event: APIGatewayProxyEvent
): Promise<APIGatewayProxyResult> {
  try {
    requireRole(event, ['ADMIN']);
    const query = validateWithSchema(
      listAdminDonationsQuerySchema,
      event.queryStringParameters ?? {},
      'Invalid query parameters'
    );
    const { items, nextToken } = await adminDonationsService.listDonations({
      limit: query.limit ?? 20,
      nextToken: query.nextToken,
    });
    return successResponse(items, 200, {
      limit: query.limit ?? 20,
      ...(nextToken ? { nextToken } : {}),
    });
  } catch (err) {
    return errorResponse(err);
  }
}
