
import type {
  APIGatewayProxyEvent,
  APIGatewayProxyResult,
} from "aws-lambda";

import { createCollectionService } from "../../services/collectionServiceFactory";

import { verifyBatchSchema } from "../../validators/collectionValidators";

import {
  successResponse,
  errorResponse,
  notFoundResponse,
  unauthorizedResponse,
  forbiddenResponse,
  serverErrorResponse,
} from "../../utils/apiResponse";

const collectionService = createCollectionService();

/**
 * POST /v1/collection-batches/{id}/verify
 *
 * Only the volunteer assigned to a batch can verify it.
 */
export async function handler(
  event: APIGatewayProxyEvent
): Promise<APIGatewayProxyResult> {
  // 1. Authenticate volunteer
  const claims = event.requestContext.authorizer?.claims;
  const volunteerId = claims?.sub;

  if (!volunteerId) {
    return unauthorizedResponse("Authentication required");
  }

  // 2. Get batch ID from route parameters
  const batchId = event.pathParameters?.id;

  if (!batchId) {
    return errorResponse("Batch ID is required", 400);
  }

  // 3. Parse request body
  if (!event.body) {
    return errorResponse("Request body is required", 400);
  }

  let requestBody: unknown;

  try {
    requestBody = JSON.parse(event.body);
  } catch {
    return errorResponse("Invalid JSON request body", 400);
  }

  // 4. Validate verification data
  const validation = verifyBatchSchema.safeParse(requestBody);

  if (!validation.success) {
    return errorResponse(
      validation.error.issues
        .map((issue) => issue.message)
        .join(", "),
      400
    );
  }

  // 5. Verify batch through collection service
  try {
    const result = await collectionService.verifyBatch(
      batchId,
      volunteerId,
      validation.data
    );

    return successResponse(
      result,
      "Collection batch verified successfully",
      200
    );
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "An unexpected error occurred";

    if (message.toLowerCase().includes("not found")) {
      return notFoundResponse(message);
    }

    if (
      message.toLowerCase().includes("assigned volunteer") ||
      message.toLowerCase().includes("not authorized")
    ) {
      return forbiddenResponse(message);
    }

    if (
      message.toLowerCase().includes("status") ||
      message.toLowerCase().includes("already") ||
      message.toLowerCase().includes("conflict")
    ) {
      return errorResponse(message, 409);
    }

    console.error("Verify batch error:", error);

    return serverErrorResponse(
      "Failed to verify collection batch"
    );
  }
}
