
import type {
  APIGatewayProxyEvent,
  APIGatewayProxyResult,
} from "aws-lambda";

import type {
  CollectionRepository,
} from "../../repositories/collectionRepository";

import {
  successResponse,
  unauthorizedResponse,
  serverErrorResponse,
} from "../../utils/apiResponse";

/**
 * GET /v1/volunteers/tasks
 *
 * Returns collection tasks assigned to the authenticated volunteer.
 */
export function createGetTasksHandler(
  collectionRepository: CollectionRepository
) {
  return async function handler(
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

      if (!volunteerId) {
        return unauthorizedResponse(
          "Volunteer identity could not be determined"
        );
      }

      const batches =
        await collectionRepository.getBatchesByVolunteer(
          volunteerId
        );

      const tasks = batches.map((batch) => ({
        batchId: batch.batchId,
        locationId: batch.locationId,
        donationIds: batch.donationIds,
        status: batch.status,
        createdAt: batch.createdAt,
        updatedAt: batch.updatedAt,
      }));

      return successResponse(
        tasks,
        "Volunteer collection tasks retrieved successfully"
      );
    } catch (error) {
      console.error("Get volunteer tasks error:", error);

      return serverErrorResponse();
    }
  };
}
