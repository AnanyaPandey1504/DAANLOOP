
import type {
  APIGatewayProxyEvent,
  APIGatewayProxyResult,
} from "aws-lambda";

import { createCollectionService } from "../../services/collectionServiceFactory";

import { assignCollectionBatchSchema } from "../../validators/collectionValidators";

import {
  successResponse,
  unauthorizedResponse,
  notFoundResponse,
  errorResponse,
  serverErrorResponse,
} from "../../utils/apiResponse";

const collectionService = createCollectionService();

/**
 * POST /v1/collection-batches/{id}/assign
 */
export async function handler(
  event: APIGatewayProxyEvent
): Promise<APIGatewayProxyResult> {
  try {
    const claims = event.requestContext.authorizer?.claims;

    if (!claims?.sub) {
      return unauthorizedResponse();
    }

    const batchId = event.pathParameters?.id;

    if (!batchId) {
      return errorResponse("Batch ID is required");
    }

    if (!event.body) {
      return errorResponse("Request body is required");
    }

    let body: unknown;

    try {
      body = JSON.parse(event.body);
    } catch {
      return errorResponse("Invalid JSON request body");
    }

    const validation = assignCollectionBatchSchema.safeParse(body);

    if (!validation.success) {
      return errorResponse(
        validation.error.issues
          .map((issue) => issue.message)
          .join(", ")
      );
    }

    const batch = await collectionService.assignBatch(
      batchId,
      validation.data
    );

    return successResponse(
      batch,
      "Volunteer assigned successfully"
    );
  } catch (error) {
    console.error("Assign collection batch error:", error);

    if (error instanceof Error) {
      if (
        error.message ===
        "Batch not found or cannot be assigned in its current state"
      ) {
        return notFoundResponse(error.message);
      }

      return errorResponse(error.message);
    }

    return serverErrorResponse();
  }
}
