
import type {
  APIGatewayProxyEvent,
  APIGatewayProxyResult,
} from "aws-lambda";

import { DynamoDonationReader } from "../../repositories/dynamoDonationReader";

import {
  successResponse,
  unauthorizedResponse,
  serverErrorResponse,
} from "../../utils/apiResponse";

/**
 * GET /v1/volunteers/pending-donations
 *
 * Returns pending donations from all active locations
 * for an authenticated volunteer.
 */
export async function handler(
  event: APIGatewayProxyEvent
): Promise<APIGatewayProxyResult> {
  try {
    const claims = event.requestContext.authorizer?.claims;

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

    const donationReader = new DynamoDonationReader();

    const pendingDonations =
      await donationReader.getPendingDonations();

    const responseData = pendingDonations.map((donation) => ({
      donationId: donation.donationId,
      locationId: donation.locationId,
      status: donation.status,
      items: donation.items,
      photoKey: donation.photoKey ?? null,
    }));

    return successResponse(
      responseData,
      "Pending donations retrieved successfully"
    );
  } catch (error) {
    console.error("Get pending donations error:", error);

    return serverErrorResponse();
  }
}
