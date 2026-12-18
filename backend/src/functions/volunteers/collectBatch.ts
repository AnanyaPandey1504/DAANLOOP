
import type {
  APIGatewayProxyEvent,
  APIGatewayProxyResult,
} from "aws-lambda";

import type { CollectionService } from "../../services/collectionService";

import {
  successResponse,
  unauthorizedResponse,
  errorResponse,
  serverErrorResponse,
} from "../../utils/apiResponse";

/**
 * POST /v1/collection-batches/{id}/collect
 */
export function collectBatchHandler(
  collectionService: CollectionService
) {
  return async function handler(
    event: APIGatewayProxyEvent
  ): Promise<APIGatewayProxyResult> {
    try {
      const claims = event.requestContext.authorizer?.claims;

      if (!claims?.sub) {
        return unauthorizedResponse();
      }

      const volunteerId = claims.sub as string;

      const batchId = event.pathParameters?.id;

      if (!batchId) {
        return errorResponse("Batch ID is required");
      }

      const batch = await collectionService.collectBatch(
        batchId,
        volunteerId
      );

      return successResponse(
        batch,
        "Donations marked as collected successfully"
      );
    } catch (error) {
      console.error("Collect batch error:", error);

      if (error instanceof Error) {
        if (error.message === "Collection batch not found") {
          return errorResponse(error.message, 404);
        }

        if (
          error.message === "You are not assigned to this collection batch"
        ) {
          return errorResponse(error.message, 403);
        }

        return errorResponse(error.message);
      }

      return serverErrorResponse();
    }
  };
}
