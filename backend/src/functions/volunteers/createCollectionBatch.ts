
import type {
  APIGatewayProxyEvent,
  APIGatewayProxyResult,
} from "aws-lambda";

import type { CollectionService } from "../../services/collectionService";

import { createCollectionBatchSchema } from "../../validators/collectionValidators";

import {
  successResponse,
  unauthorizedResponse,
  errorResponse,
  serverErrorResponse,
} from "../../utils/apiResponse";

/**
 * POST /v1/collection-batches
 */
export function createCollectionBatchHandler(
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

      if (!event.body) {
        return errorResponse("Request body is required");
      }

      let body: unknown;

      try {
        body = JSON.parse(event.body);
      } catch {
        return errorResponse("Invalid JSON request body");
      }

      const validation = createCollectionBatchSchema.safeParse(body);

      if (!validation.success) {
        return errorResponse(
          validation.error.issues
            .map((issue) => issue.message)
            .join(", ")
        );
      }

      const batch = await collectionService.createBatch(
        validation.data
      );

      return successResponse(
        batch,
        "Collection batch created successfully",
        201
      );
    } catch (error) {
      console.error("Create collection batch error:", error);

      if (error instanceof Error) {
        return errorResponse(error.message);
      }

      return serverErrorResponse();
    }
  };
}
