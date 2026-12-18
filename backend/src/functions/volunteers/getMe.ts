
import type {
  APIGatewayProxyEvent,
  APIGatewayProxyResult,
} from "aws-lambda";

import {
  successResponse,
  unauthorizedResponse,
  serverErrorResponse,
} from "../../utils/apiResponse";

/**
 * GET /v1/volunteers/me
 *
 * Returns the authenticated volunteer's identity.
 *
 * The API Gateway Cognito authorizer supplies identity claims.
 */
export async function handler(
  event: APIGatewayProxyEvent
): Promise<APIGatewayProxyResult> {
  try {
    const claims =
      event.requestContext.authorizer?.claims;

    if (!claims) {
      return unauthorizedResponse(
        "Authentication is required"
      );
    }

    const volunteerId = claims.sub as string | undefined;

    const email = claims.email as string | undefined;

    const name =
      (claims.name as string | undefined) ??
      (claims["cognito:username"] as string | undefined);

    if (!volunteerId) {
      return unauthorizedResponse(
        "Volunteer identity could not be determined"
      );
    }

    return successResponse(
      {
        volunteerId,
        email: email ?? null,
        name: name ?? null,
      },
      "Volunteer profile retrieved successfully"
    );
  } catch (error) {
    console.error("Get volunteer profile error:", error);

    return serverErrorResponse();
  }
}
