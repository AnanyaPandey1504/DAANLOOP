
import type {
  APIGatewayProxyEvent,
  APIGatewayProxyResult,
} from "aws-lambda";

import { createCollectionService } from "../../services/collectionServiceFactory";

import {
  successResponse,
  unauthorizedResponse,
  notFoundResponse,
  serverErrorResponse,
} from "../../utils/apiResponse";

const collectionService = createCollectionService();

/**
 * GET /v1/volunteers/donations/{id}
 *
 * Retrieves details of an individual donation.
 */
export async function handler(
  event: APIGatewayProxyEvent
): Promise<APIGatewayProxyResult> {
  try {
    const claims =
      event.requestContext.authorizer?.claims;

    if (!claims?.sub) {
      return unauthorizedResponse(
        "Authentication is required"
      );
    }

    const donationId = event.pathParameters?.id;

    if (!donationId) {
      return notFoundResponse(
        "Donation ID is required"
      );
    }

    const donation =
      await collectionService.getDonationDetails(donationId);

    if (!donation) {
      return notFoundResponse(
        "Donation not found"
      );
    }

    const donationDetails = {
      donationId: donation.donationId,
      locationId: donation.locationId,
      status: donation.status,
      items: donation.items,
      photoKey: donation.photoKey ?? null,
    };

    return successResponse(
      donationDetails,
      "Donation details retrieved successfully"
    );
  } catch (error) {
    console.error("Get donation details error:", error);

    return serverErrorResponse();
  }
}
