import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { requireRole } from '../../../shared/auth';
import { errorResponse, successResponse } from '../../../shared/response';
import { validateWithSchema } from '../../../shared/validation';
import { adminDonationIdParamSchema } from '../../../modules/admin/donations/admin-donations.schema';
import { AdminDonationsService } from '../../../modules/admin/donations/admin-donations.service';

import { DynamoAdminDonationsReader } from '../../../modules/admin/donations/donation-reader';

const adminDonationsService = new AdminDonationsService(new DynamoAdminDonationsReader());

/**
 * GET /v1/admin/donations/{id}
 * Returns sanitized donation details for ADMIN users.
 */
export async function handler(
  event: APIGatewayProxyEvent
): Promise<APIGatewayProxyResult> {
  try {
    requireRole(event, ['ADMIN']);
    const { id } = validateWithSchema(
      adminDonationIdParamSchema,
      event.pathParameters ?? {},
      'Invalid path parameters'
    );
    const donation = await adminDonationsService.getDonationById(id);
    return successResponse(donation, 200);
  } catch (err) {
    return errorResponse(err);
  }
}
