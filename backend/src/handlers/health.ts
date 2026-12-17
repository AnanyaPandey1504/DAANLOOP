import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { errorResponse, successResponse } from '../shared/response';

/**
 * GET /v1/health
 * Returns service health status per docs/api.md.
 */
export async function handler(
  _event: APIGatewayProxyEvent
): Promise<APIGatewayProxyResult> {
  try {
    return successResponse({
      status: 'ok',
      version: '1.0.0',
    });
  } catch (err) {
    return errorResponse(err);
  }
}
