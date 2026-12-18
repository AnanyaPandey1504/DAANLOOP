
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import type { APIGatewayProxyEvent } from "aws-lambda";

import { createGetInventoryHandler } from "../../src/functions/inventory/getInventory";
import type { InventoryService } from "../../src/services/inventoryService";
import { InventoryDomainError } from "../../src/errors/inventoryErrors";

function createEvent(
  claims?: Record<string, unknown>,
  queryStringParameters: Record<string, string> | null = null
): APIGatewayProxyEvent {
  return {
    requestContext: {
      authorizer: claims
        ? { claims }
        : undefined,
    },
    queryStringParameters,
  } as unknown as APIGatewayProxyEvent;
}

function parseBody(response: { body: string }) {
  return JSON.parse(response.body);
}

describe("GET /v1/inventory handler", () => {
  const getInventory = vi.fn();

  const inventoryService = {
    getInventory,
  } as unknown as InventoryService;

  const handler = createGetInventoryHandler(inventoryService);

  beforeEach(() => {
    vi.clearAllMocks();
    getInventory.mockResolvedValue([]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns 401 when authentication is missing", async () => {
    const response = await handler(createEvent());

    expect(response.statusCode).toBe(401);
    expect(parseBody(response).success).toBe(false);
    expect(getInventory).not.toHaveBeenCalled();
  });

  it("returns 403 when the user has no permitted group", async () => {
    const response = await handler(
      createEvent({
        sub: "user-123",
        "cognito:groups": "NGO",
      })
    );

    expect(response.statusCode).toBe(403);
    expect(getInventory).not.toHaveBeenCalled();
  });

  it("allows an Admin to retrieve inventory", async () => {
    const inventory = [
      {
        category: "Blankets",
        locationId: "LOC-01",
        quantity: 10,
        status: "AVAILABLE",
      },
    ];

    getInventory.mockResolvedValue(inventory);

    const response = await handler(
      createEvent({
        sub: "admin-123",
        "cognito:groups": "ADMIN",
      })
    );

    expect(response.statusCode).toBe(200);
    expect(parseBody(response).success).toBe(true);
    expect(parseBody(response).data).toEqual(inventory);
    expect(getInventory).toHaveBeenCalledWith({});
  });

  it("allows a Volunteer to retrieve inventory", async () => {
    const response = await handler(
      createEvent({
        sub: "volunteer-123",
        "cognito:groups": "VOLUNTEER",
      })
    );

    expect(response.statusCode).toBe(200);
    expect(getInventory).toHaveBeenCalledWith({});
  });

  it("accepts valid inventory query filters", async () => {
    const response = await handler(
      createEvent(
        {
          sub: "admin-123",
          "cognito:groups": "ADMIN",
        },
        {
          locationId: "LOC-01",
          category: "Blankets",
          status: "AVAILABLE",
        }
      )
    );

    expect(response.statusCode).toBe(200);
    expect(getInventory).toHaveBeenCalledWith({
      locationId: "LOC-01",
      category: "Blankets",
      status: "AVAILABLE",
    });
  });

  it("returns 400 for an invalid inventory status", async () => {
    const response = await handler(
      createEvent(
        {
          sub: "admin-123",
          "cognito:groups": "ADMIN",
        },
        {
          status: "INVALID_STATUS",
        }
      )
    );

    expect(response.statusCode).toBe(400);
    expect(parseBody(response).success).toBe(false);
    expect(getInventory).not.toHaveBeenCalled();
  });

  it("returns 400 when an unknown query parameter is supplied", async () => {
    const response = await handler(
      createEvent(
        {
          sub: "admin-123",
          "cognito:groups": "ADMIN",
        },
        {
          unknownFilter: "value",
        }
      )
    );

    expect(response.statusCode).toBe(400);
    expect(getInventory).not.toHaveBeenCalled();
  });

  it("maps typed domain errors to their HTTP status and code", async () => {
    getInventory.mockRejectedValue(
      new InventoryDomainError(
        "Inventory conflict",
        "INVENTORY_VERSION_CONFLICT",
        409
      )
    );

    const consoleSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    const response = await handler(
      createEvent({
        sub: "admin-123",
        "cognito:groups": "ADMIN",
      })
    );

    expect(response.statusCode).toBe(409);
    expect(parseBody(response)).toMatchObject({
      success: false,
      code: "INVENTORY_VERSION_CONFLICT",
      message: "Inventory conflict",
    });

    expect(consoleSpy).toHaveBeenCalled();
  });

  it("returns a generic 500 for unexpected errors", async () => {
    getInventory.mockRejectedValue(
      new Error("Sensitive internal database details")
    );

    vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await handler(
      createEvent({
        sub: "admin-123",
        "cognito:groups": "ADMIN",
      })
    );

    expect(response.statusCode).toBe(500);
    expect(parseBody(response)).toMatchObject({
      success: false,
      message: "Internal server error",
    });

    expect(response.body).not.toContain(
      "Sensitive internal database details"
    );
  });
});
