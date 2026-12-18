
import type {
  APIGatewayProxyResult,
} from "aws-lambda";

/**
 * Standard success response.
 */
export function successResponse<T>(
  data: T,
  message = "Request successful",
  statusCode = 200
): APIGatewayProxyResult {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      success: true,
      message,
      data,
    }),
  };
}

/**
 * Standard error response.
 */
export function errorResponse(
  message: string,
  statusCode = 400
): APIGatewayProxyResult {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      success: false,
      message,
    }),
  };
}

/**
 * Standard response for resource not found.
 */
export function notFoundResponse(
  message = "Resource not found"
): APIGatewayProxyResult {
  return errorResponse(message, 404);
}

/**
 * Standard response for unauthorized requests.
 */
export function unauthorizedResponse(
  message = "Unauthorized access"
): APIGatewayProxyResult {
  return errorResponse(message, 401);
}

/**
 * Standard response for forbidden requests.
 */
export function forbiddenResponse(
  message = "You do not have permission to perform this action"
): APIGatewayProxyResult {
  return errorResponse(message, 403);
}

/**
 * Standard response for server errors.
 */
export function serverErrorResponse(
  message = "Internal server error"
): APIGatewayProxyResult {
  return errorResponse(message, 500);
}
