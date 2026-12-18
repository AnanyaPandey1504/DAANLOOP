
import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type { APIGatewayProxyEvent } from "aws-lambda";

import { createUpdateInventoryHandler } from "../../src/functions/inventory/updateInventory";
import type { InventoryService } from "../../src/services/inventoryService";
import {
  InventoryDomainError,
  InventoryNotFoundError,
  InventoryVersionConflictError,
} from "../../src/errors/inventoryErrors";

function createEvent(
  claims?: Record<string, unknown>,
  options?: {
    pathParameters?: Record<string, string>;
    queryStringParameters?: Record<string, string>;
    body?: string | null;
  }
): APIGatewayProxyEvent {
  return {
    requestContext: {
      authorizer: claims ? { claims } : undefined,
    },
    pathParameters: options?.pathParameters ?? {
      category: "Blankets",
    },
    queryStringParameters: options?.queryStringParameters ?? {
      locationId: "LOC-01",
      status: "AVAILABLE",
      expectedVersion: "1",
    },
    body:
      options && "body" in options
        ? options.body
        : JSON.stringify({
            quantity: 15,
            reason: "Verified stock adjustment",
          }),
  } as unknown as APIGatewayProxyEvent;
}

function parseBody(response: { body: string }) {
  return JSON.parse(response.body);
}

describe("PATCH /v1/admin/inventory/{category} handler", () => {
  const updateInventory = vi.fn();

  const inventoryService = {
    updateInventory,
  } as unknown as InventoryService;

  const handler =
    createUpdateInventoryHandler(inventoryService);

  const adminClaims = {
    sub: "admin-123",
    "cognito:groups": "ADMIN",
  };

  beforeEach(() => {
    vi.clearAllMocks();

    updateInventory.mockResolvedValue({
      category: "Blankets",
      locationId: "LOC-01",
      quantity: 15,
      status: "AVAILABLE",
      version: 2,
    });
  });

  it("returns 401 when authentication is missing", async () => {
    const response = await handler(createEvent());

    expect(response.statusCode).toBe(401);
    expect(parseBody(response).success).toBe(false);
    expect(updateInventory).not.toHaveBeenCalled();
  });

  it("returns 403 when a Volunteer tries to update inventory", async () => {
    const response = await handler(
      createEvent({
        sub: "volunteer-123",
        "cognito:groups": "VOLUNTEER",
      })
    );

    expect(response.statusCode).toBe(403);
    expect(updateInventory).not.toHaveBeenCalled();
  });

  it("allows Admin to update inventory", async () => {
    const response = await handler(createEvent(adminClaims));

    expect(response.statusCode).toBe(200);
    expect(parseBody(response)).toMatchObject({
      success: true,
      message: "Inventory updated successfully",
      data: {
        category: "Blankets",
        locationId: "LOC-01",
        quantity: 15,
        status: "AVAILABLE",
        version: 2,
      },
    });

    expect(updateInventory).toHaveBeenCalledWith(
      "LOC-01",
      "Blankets",
      "AVAILABLE",
      {
        quantity: 15,
        reason: "Verified stock adjustment",
      },
      1
    );
  });

  it("returns 400 when required query parameters are missing", async () => {
    const response = await handler(
      createEvent(adminClaims, {
        queryStringParameters: {
          locationId: "LOC-01",
        },
      })
    );

    expect(response.statusCode).toBe(400);
    expect(updateInventory).not.toHaveBeenCalled();
  });

  it("returns 400 for an invalid inventory status", async () => {
    const response = await handler(
      createEvent(adminClaims, {
        queryStringParameters: {
          locationId: "LOC-01",
          status: "INVALID",
          expectedVersion: "1",
        },
      })
    );

    expect(response.statusCode).toBe(400);
    expect(updateInventory).not.toHaveBeenCalled();
  });

  it("returns 400 for an invalid expectedVersion", async () => {
    const response = await handler(
      createEvent(adminClaims, {
        queryStringParameters: {
          locationId: "LOC-01",
          status: "AVAILABLE",
          expectedVersion: "0",
        },
      })
    );

    expect(response.statusCode).toBe(400);
    expect(updateInventory).not.toHaveBeenCalled();
  });

  it("returns 400 when the request body is missing", async () => {
    const response = await handler(
      createEvent(adminClaims, {
        body: null,
      })
    );

    expect(response.statusCode).toBe(400);
    expect(updateInventory).not.toHaveBeenCalled();
  });

  it("returns 400 when the request body contains invalid JSON", async () => {
    const response = await handler(
      createEvent(adminClaims, {
        body: "{invalid-json",
      })
    );

    expect(response.statusCode).toBe(400);
    expect(updateInventory).not.toHaveBeenCalled();
  });

  it("returns 400 when quantity is invalid", async () => {
    const response = await handler(
      createEvent(adminClaims, {
        body: JSON.stringify({
          quantity: -5,
          reason: "Stock adjustment",
        }),
      })
    );

    expect(response.statusCode).toBe(400);
    expect(updateInventory).not.toHaveBeenCalled();
  });

  it("returns 400 when reason is missing", async () => {
    const response = await handler(
      createEvent(adminClaims, {
        body: JSON.stringify({
          quantity: 10,
        }),
      })
    );

    expect(response.statusCode).toBe(400);
    expect(updateInventory).not.toHaveBeenCalled();
  });

  it("maps inventory not found errors to HTTP 404", async () => {
    updateInventory.mockRejectedValue(
      new InventoryNotFoundError()
    );

    vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await handler(createEvent(adminClaims));

    expect(response.statusCode).toBe(404);
    expect(parseBody(response)).toMatchObject({
      success: false,
      code: "INVENTORY_NOT_FOUND",
    });
  });

  it("maps version conflicts to HTTP 409", async () => {
    updateInventory.mockRejectedValue(
      new InventoryVersionConflictError()
    );

    vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await handler(createEvent(adminClaims));

    expect(response.statusCode).toBe(409);
    expect(parseBody(response)).toMatchObject({
      success: false,
      code: "INVENTORY_VERSION_CONFLICT",
    });
  });

  it("maps other typed domain errors to their HTTP status and code", async () => {
    updateInventory.mockRejectedValue(
      new InventoryDomainError(
        "Inventory conflict",
        "RESERVATION_CONFLICT",
        409
      )
    );

    vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await handler(createEvent(adminClaims));

    expect(response.statusCode).toBe(409);
    expect(parseBody(response)).toMatchObject({
      success: false,
      code: "RESERVATION_CONFLICT",
      message: "Inventory conflict",
    });
  });

  it("returns a generic 500 for unexpected errors", async () => {
    updateInventory.mockRejectedValue(
      new Error("Sensitive internal database details")
    );

    vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await handler(createEvent(adminClaims));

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
