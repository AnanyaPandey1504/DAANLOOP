
import type {
  APIGatewayProxyEvent,
  APIGatewayProxyResult,
} from "aws-lambda";

import type {
  DonationReader,
} from "../../repositories/collectionRepository";

import {
  successResponse,
  unauthorizedResponse,
  notFoundResponse,
  serverErrorResponse,
} from "../../utils/apiResponse";

/**
 * GET /v1/volunteers/donations/{id}
 *
 * Retrieves details of an individual donation.
 */
export function createGetDonationDetailsHandler(
  donationReader: DonationReader
) {
  return async function handler(
    event: APIGatewayProxyEvent
  ): Promise<APIGatewayProxyResult> {
    try {
      // Verify authentication.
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

      // Extract donation ID from the URL.
      const donationId = event.pathParameters?.id;

      if (!donationId) {
        return notFoundResponse(
          "Donation ID is required"
        );
      }

      // Retrieve donation details.
      const donation =
        await donationReader.getDonation(donationId);

      if (!donation) {
        return notFoundResponse(
          "Donation not found"
        );
      }

      // Return only the information volunteers need.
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
  };
}
