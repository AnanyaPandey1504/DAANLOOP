import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { requireRole } from '../../shared/auth';
import { errorResponse, successResponse } from '../../shared/response';

/**
 * GET /v1/ngos/me
 * Returns the authenticated NGO's identity from trusted Cognito claims.
 */
export async function handler(
  event: APIGatewayProxyEvent
): Promise<APIGatewayProxyResult> {
  try {
    const auth = requireRole(event, ['NGO']);
    return successResponse(
      {
        ngoId: auth.userId,
        roles: auth.roles,
        ...(auth.email ? { email: auth.email } : {}),
      },
      200
    );
  } catch (err) {
    return errorResponse(err);
  }
}
