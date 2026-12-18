
import type {
  APIGatewayProxyEvent,
  APIGatewayProxyResult,
} from "aws-lambda";

import { InventoryService } from "../../services/inventoryService";

import {
  inventorySummaryQuerySchema,
} from "../../validators/inventoryValidators";

import {
  calculateAvailableByCategory,
} from "../../utils/inventoryCalculations";

import {
  successResponse,
  errorResponse,
  unauthorizedResponse,
  forbiddenResponse,
  serverErrorResponse,
} from "../../utils/apiResponse";

/**
 * GET /v1/inventory/summary
 *
 * ADMIN / VOLUNTEER:
 * Returns overall or location-wise inventory summary.
 *
 * NGO:
 * Returns combined AVAILABLE quantities by category only.
 *
 * TODO: Configure Cognito User Pool Groups.
 */
export function createGetInventorySummaryHandler(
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

      // Extract Cognito groups.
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

      const isAdmin = groups.includes("ADMIN");
      const isVolunteer = groups.includes("VOLUNTEER");
      const isNGO = groups.includes("NGO");

      if (!isAdmin && !isVolunteer && !isNGO) {
        return forbiddenResponse(
          "You do not have permission to access inventory summaries"
        );
      }

      const validation =
        inventorySummaryQuerySchema.safeParse(
          event.queryStringParameters ?? {}
        );

      if (!validation.success) {
        return errorResponse(
          validation.error.issues
            .map((issue) => issue.message)
            .join(", "),
          400
        );
      }

      // NGO receives combined AVAILABLE stock only.
      // Location filters are deliberately ignored.
      if (isNGO && !isAdmin && !isVolunteer) {
        const availableRecords =
          await inventoryService.getInventory({
            status: "AVAILABLE",
          });

        const categorySummaries =
          calculateAvailableByCategory(availableRecords);

        const totalAvailable = categorySummaries.reduce(
          (total, item) => total + item.available,
          0
        );

        return successResponse(
          {
            totalAvailable,
            categories: categorySummaries,
          },
          "Combined available inventory retrieved successfully"
        );
      }

      // Admin and Volunteer receive status-wise summaries.
      const summary =
        await inventoryService.getInventorySummary(
          validation.data
        );

      return successResponse(
        summary,
        "Inventory summary retrieved successfully"
      );
    } catch (error) {
      console.error("Get inventory summary error:", error);

      return serverErrorResponse(
        "Failed to retrieve inventory summary"
      );
    }
  };
}
