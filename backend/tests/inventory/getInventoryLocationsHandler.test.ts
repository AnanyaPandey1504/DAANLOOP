
import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type { APIGatewayProxyEvent } from "aws-lambda";

import { createGetInventoryLocationsHandler } from "../../src/functions/inventory/getInventoryLocations";
import type { InventoryService } from "../../src/services/inventoryService";
import { InventoryDomainError } from "../../src/errors/inventoryErrors";

function createEvent(
  claims?: Record<string, unknown>
): APIGatewayProxyEvent {
  return {
    requestContext: {
      authorizer: claims ? { claims } : undefined,
    },
  } as unknown as APIGatewayProxyEvent;
}

function parseBody(response: { body: string }) {
  return JSON.parse(response.body);
}

describe("GET /v1/inventory/locations handler", () => {
  const getInventoryLocations = vi.fn();

  const inventoryService = {
    getInventoryLocations,
  } as unknown as InventoryService;

  const handler =
    createGetInventoryLocationsHandler(inventoryService);

  beforeEach(() => {
    vi.clearAllMocks();
    getInventoryLocations.mockResolvedValue([
      "LOC-01",
      "LOC-02",
      "LOC-03",
    ]);
  });

  it("returns 401 when authentication is missing", async () => {
    const response = await handler(createEvent());

    expect(response.statusCode).toBe(401);
    expect(parseBody(response).success).toBe(false);
    expect(getInventoryLocations).not.toHaveBeenCalled();
  });

  it("returns 403 when the user has no permitted group", async () => {
    const response = await handler(
      createEvent({
        sub: "user-123",
        "cognito:groups": "NGO",
      })
    );

    expect(response.statusCode).toBe(403);
    expect(getInventoryLocations).not.toHaveBeenCalled();
  });

  it("allows an Admin to retrieve inventory locations", async () => {
    const response = await handler(
      createEvent({
        sub: "admin-123",
        "cognito:groups": "ADMIN",
      })
    );

    expect(response.statusCode).toBe(200);
    expect(parseBody(response)).toMatchObject({
      success: true,
      data: ["LOC-01", "LOC-02", "LOC-03"],
    });

    expect(getInventoryLocations).toHaveBeenCalledOnce();
  });

  it("allows a Volunteer to retrieve inventory locations", async () => {
    const response = await handler(
      createEvent({
        sub: "volunteer-123",
        "cognito:groups": "VOLUNTEER",
      })
    );

    expect(response.statusCode).toBe(200);
    expect(parseBody(response).success).toBe(true);
    expect(getInventoryLocations).toHaveBeenCalledOnce();
  });

  it("supports Cognito groups supplied as a JSON array string", async () => {
    const response = await handler(
      createEvent({
        sub: "admin-123",
        "cognito:groups": '["ADMIN"]',
      })
    );

    expect(response.statusCode).toBe(200);
    expect(getInventoryLocations).toHaveBeenCalledOnce();
  });

  it("maps typed domain errors to their HTTP status and code", async () => {
    getInventoryLocations.mockRejectedValue(
      new InventoryDomainError(
        "Inventory conflict",
        "INVENTORY_VERSION_CONFLICT",
        409
      )
    );

    vi.spyOn(console, "error").mockImplementation(() => {});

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
  });

  it("returns a generic 500 for unexpected errors", async () => {
    getInventoryLocations.mockRejectedValue(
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
