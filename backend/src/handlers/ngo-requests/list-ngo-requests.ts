import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { requireRole } from '../../shared/auth';
import { errorResponse, successResponse } from '../../shared/response';
import { validateWithSchema } from '../../shared/validation';
import { RealInventoryReadService } from '../../modules/inventory/dynamodb-inventory-read.service';
import { NgoRequestsRepository } from '../../modules/ngo-requests/ngo-requests.repository';
import { listNgoRequestsQuerySchema } from '../../modules/ngo-requests/ngo-requests.schema';
import { NgoRequestsService } from '../../modules/ngo-requests/ngo-requests.service';

const ngoRequestsService = new NgoRequestsService(
  new NgoRequestsRepository(),
  new RealInventoryReadService()
);

/**
 * GET /v1/ngos/requests
 * Lists NGO stock requests belonging to the authenticated NGO.
 */
export async function handler(
  event: APIGatewayProxyEvent
): Promise<APIGatewayProxyResult> {
  try {
    const auth = requireRole(event, ['NGO']);
    const query = validateWithSchema(
      listNgoRequestsQuerySchema,
      event.queryStringParameters ?? {},
      'Invalid query parameters'
    );

    const { items, nextToken } = await ngoRequestsService.listRequestsForNgo(
      auth.userId,
      {
        limit: query.limit ?? 20,
        nextToken: query.nextToken,
      }
    );

    return successResponse(items, 200, {
      limit: query.limit ?? 20,
      ...(nextToken ? { nextToken } : {}),
    });
  } catch (err) {
    return errorResponse(err);
  }
}
