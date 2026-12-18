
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
  serverErrorResponse,
} from "../../utils/apiResponse";

/**
 * GET /v1/volunteers/pending-donations
 *
 * Returns donations awaiting volunteer collection.
 */
export function createGetPendingDonationsHandler(
  donationReader: DonationReader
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

      // Retrieve donations from the fixed collection locations.
      const locationIds = [
        "LOC-01",
        "LOC-02",
        "LOC-03",
      ];

      const donationGroups = await Promise.all(
        locationIds.map((locationId) =>
          donationReader.getDonationsByLocation(locationId)
        )
      );

      const pendingDonations = donationGroups
        .flat()
        .filter(
          (donation) =>
            donation.status === "SUBMITTED" ||
            donation.status === "PENDING_COLLECTION"
        )
        .map((donation) => ({
          donationId: donation.donationId,
          locationId: donation.locationId,
          status: donation.status,
          items: donation.items,
          photoKey: donation.photoKey ?? null,
        }));

      return successResponse(
        pendingDonations,
        "Pending donations retrieved successfully"
      );
    } catch (error) {
      console.error("Get pending donations error:", error);

      return serverErrorResponse();
    }
  };
}
