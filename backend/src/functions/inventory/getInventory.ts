
import type {
  APIGatewayProxyEvent,
  APIGatewayProxyResult,
} from "aws-lambda";

import { InventoryService } from "../../services/inventoryService";

import {
  inventoryQuerySchema,
} from "../../validators/inventoryValidators";

import {
  successResponse,
  errorResponse,
  unauthorizedResponse,
  forbiddenResponse,
  serverErrorResponse,
} from "../../utils/apiResponse";

/**
 * GET /v1/inventory
 *
 * Returns location-wise inventory records.
 *
 * Access: ADMIN and VOLUNTEER.
 *
 * TODO: Configure Cognito User Pool Groups and ensure
 * API Gateway exposes the cognito:groups claim.
 */
export function createGetInventoryHandler(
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

      // Cognito groups are expected as a comma-separated claim.
      // Support JSON-array strings as well.
      const rawGroups = claims["cognito:groups"];

      let groups: string[] = [];

      if (typeof rawGroups === "string") {
        try {
          const parsed: unknown = JSON.parse(rawGroups);

          if (Array.isArray(parsed)) {
            groups = parsed.filter(
              (group): group is string =>
                typeof group === "string"
            );
          } else {
            groups = rawGroups
              .split(",")
              .map((group) => group.trim())
              .filter(Boolean);
          }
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
          "Only Admins and Volunteers can access location-wise inventory"
        );
      }

      const validation = inventoryQuerySchema.safeParse(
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

      const inventory = await inventoryService.getInventory(
        validation.data
      );

      return successResponse(
        inventory,
        "Inventory retrieved successfully"
      );
    } catch (error) {
      console.error("Get inventory error:", error);

      return serverErrorResponse(
        "Failed to retrieve inventory"
      );
    }
  };
}
