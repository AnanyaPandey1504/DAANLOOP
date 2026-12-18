
import type {
  APIGatewayProxyEvent,
  APIGatewayProxyResult,
} from "aws-lambda";

import { InventoryService } from "../../services/inventoryService";

import {
  successResponse,
  unauthorizedResponse,
  forbiddenResponse,
  serverErrorResponse,
} from "../../utils/apiResponse";

/**
 * GET /v1/inventory/locations
 *
 * Returns locations containing inventory records.
 *
 * Access: ADMIN and VOLUNTEER.
 *
 * TODO: Integrate Cognito User Pool Groups.
 */
export function createGetInventoryLocationsHandler(
  inventoryService: InventoryService
) {
  return async function handler(
    event: APIGatewayProxyEvent
  ): Promise<APIGatewayProxyResult> {
    try {
      const claims = event.requestContext.authorizer?.claims;

      if (!claims?.sub) {
        return unauthorizedResponse(
          "Authentication is required"
        );
      }

      const rawGroups = claims["cognito:groups"];
      let groups: string[] = [];

      if (typeof rawGroups === "string") {
        try {
          const parsed: unknown = JSON.parse(rawGroups);

          groups = Array.isArray(parsed)
            ? parsed.filter(
                (group): group is string =>
                  typeof group === "string"
              )
            : rawGroups
                .split(",")
                .map((group) => group.trim())
                .filter(Boolean);
        } catch {
          groups = rawGroups
            .split(",")
            .map((group) => group.trim())
            .filter(Boolean);
        }
      }

      const hasPermission = groups.some(
        (group) =>
          group === "ADMIN" || group === "VOLUNTEER"
      );

      if (!hasPermission) {
        return forbiddenResponse(
          "Only Admins and Volunteers can access inventory locations"
        );
      }

      const locations =
        await inventoryService.getInventoryLocations();

      return successResponse(
        locations,
        "Inventory locations retrieved successfully"
      );
    } catch (error) {
      console.error("Get inventory locations error:", error);

      return serverErrorResponse(
        "Failed to retrieve inventory locations"
      );
    }
  };
}
