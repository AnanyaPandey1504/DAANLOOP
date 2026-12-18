
import type {
  APIGatewayProxyEvent,
  APIGatewayProxyResult,
} from "aws-lambda";

import { InventoryService } from "../../services/inventoryService";

import {
  updateInventorySchema,
} from "../../validators/inventoryValidators";

import {
  successResponse,
  errorResponse,
  unauthorizedResponse,
  forbiddenResponse,
  serverErrorResponse,
} from "../../utils/apiResponse";

/**
 * PATCH /v1/admin/inventory/{category}
 *
 * Query parameters:
 * - locationId
 * - status
 * - expectedVersion
 *
 * Request body:
 * - quantity
 * - reason
 *
 * Access: ADMIN only.
 *
 * TODO: Integrate Cognito User Pool Groups.
 */
export function createUpdateInventoryHandler(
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

      // Only Admins can manually update inventory.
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

      if (!groups.includes("ADMIN")) {
        return forbiddenResponse(
          "Only Admins can update inventory"
        );
      }

      const category = event.pathParameters?.category?.trim();

      const locationId =
        event.queryStringParameters?.locationId?.trim();

      const status =
        event.queryStringParameters?.status;

      const expectedVersionValue =
        event.queryStringParameters?.expectedVersion;

      if (!category || !locationId || !status || !expectedVersionValue) {
        return errorResponse(
          "Category, locationId, status and expectedVersion are required",
          400
        );
      }

      const allowedStatuses = [
        "AVAILABLE",
        "RESERVED",
        "PICKED_UP",
        "IN_TRANSIT",
        "DELIVERED",
      ];

      if (!allowedStatuses.includes(status)) {
        return errorResponse("Invalid inventory status", 400);
      }

      const expectedVersion = Number(expectedVersionValue);

      if (
        !Number.isSafeInteger(expectedVersion) ||
        expectedVersion < 1
      ) {
        return errorResponse("Invalid expectedVersion", 400);
      }

      if (!event.body) {
        return errorResponse("Request body is required", 400);
      }

      let requestBody: unknown;

      try {
        requestBody = JSON.parse(event.body);
      } catch {
        return errorResponse("Invalid JSON request body", 400);
      }

      const validation =
        updateInventorySchema.safeParse(requestBody);

      if (!validation.success) {
        return errorResponse(
          validation.error.issues
            .map((issue) => issue.message)
            .join(", "),
          400
        );
      }

      const updatedItem =
        await inventoryService.updateInventory(
          locationId,
          category,
          status as
            | "AVAILABLE"
            | "RESERVED"
            | "PICKED_UP"
            | "IN_TRANSIT"
            | "DELIVERED",
          validation.data,
          expectedVersion
        );

      return successResponse(
        updatedItem,
        "Inventory updated successfully"
      );
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Unexpected error";

      if (message.toLowerCase().includes("not found")) {
        return errorResponse(message, 404);
      }

      if (message.toLowerCase().includes("version conflict")) {
        return errorResponse(message, 409);
      }

      console.error("Update inventory error:", error);

      return serverErrorResponse(
        "Failed to update inventory"
      );
    }
  };
}
