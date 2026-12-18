
import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type { APIGatewayProxyEvent } from "aws-lambda";

import { createGetInventorySummaryHandler } from "../../src/functions/inventory/getInventorySummary";
import type { InventoryService } from "../../src/services/inventoryService";
import { InventoryDomainError } from "../../src/errors/inventoryErrors";

function createEvent(
  claims?: Record<string, unknown>,
  queryStringParameters: Record<string, string> | null = null
): APIGatewayProxyEvent {
  return {
    requestContext: {
      authorizer: claims ? { claims } : undefined,
    },
    queryStringParameters,
  } as unknown as APIGatewayProxyEvent;
}

function parseBody(response: { body: string }) {
  return JSON.parse(response.body);
}

describe("GET /v1/inventory/summary handler", () => {
  const getInventorySummary = vi.fn();
  const getInventory = vi.fn();

  const inventoryService = {
    getInventorySummary,
    getInventory,
  } as unknown as InventoryService;

  const handler =
    createGetInventorySummaryHandler(inventoryService);

  beforeEach(() => {
    vi.clearAllMocks();

    getInventorySummary.mockResolvedValue({
      totalItems: 100,
      available: 60,
      reserved: 20,
      pickedUp: 10,
      inTransit: 5,
      delivered: 5,
    });

    getInventory.mockResolvedValue([
      {
        category: "Blankets",
        locationId: "LOC-01",
        quantity: 10,
        status: "AVAILABLE",
      },
      {
        category: "Blankets",
        locationId: "LOC-02",
        quantity: 15,
        status: "AVAILABLE",
      },
      {
        category: "Clothes",
        locationId: "LOC-01",
        quantity: 20,
        status: "AVAILABLE",
      },
      {
        category: "Blankets",
        locationId: "LOC-01",
        quantity: 50,
        status: "RESERVED",
      },
    ]);
  });

  it("returns 401 when authentication is missing", async () => {
    const response = await handler(createEvent());

    expect(response.statusCode).toBe(401);
    expect(parseBody(response).success).toBe(false);

    expect(getInventorySummary).not.toHaveBeenCalled();
    expect(getInventory).not.toHaveBeenCalled();
  });

  it("returns 403 when the user has no permitted group", async () => {
    const response = await handler(
      createEvent({
        sub: "user-123",
        "cognito:groups": "UNKNOWN",
      })
    );

    expect(response.statusCode).toBe(403);
    expect(getInventorySummary).not.toHaveBeenCalled();
    expect(getInventory).not.toHaveBeenCalled();
  });

  it("allows Admin to retrieve the full inventory summary", async () => {
    const response = await handler(
      createEvent({
        sub: "admin-123",
        "cognito:groups": "ADMIN",
      })
    );

    expect(response.statusCode).toBe(200);
    expect(parseBody(response)).toMatchObject({
      success: true,
      data: {
        totalItems: 100,
        available: 60,
        reserved: 20,
        pickedUp: 10,
        inTransit: 5,
        delivered: 5,
      },
    });

    expect(getInventorySummary).toHaveBeenCalledWith({});
    expect(getInventory).not.toHaveBeenCalled();
  });

  it("allows Volunteer to retrieve the full inventory summary", async () => {
    const response = await handler(
      createEvent({
        sub: "volunteer-123",
        "cognito:groups": "VOLUNTEER",
      })
    );

    expect(response.statusCode).toBe(200);
    expect(getInventorySummary).toHaveBeenCalledWith({});
    expect(getInventory).not.toHaveBeenCalled();
  });

  it("returns only combined AVAILABLE quantities by category to NGO", async () => {
    const response = await handler(
      createEvent({
        sub: "ngo-123",
        "cognito:groups": "NGO",
      })
    );

    expect(response.statusCode).toBe(200);

    expect(getInventory).toHaveBeenCalledWith({
      status: "AVAILABLE",
    });

    expect(getInventorySummary).not.toHaveBeenCalled();

    const body = parseBody(response);

    expect(body.success).toBe(true);
    expect(body.data.totalAvailable).toBe(45);

    expect(body.data.categories).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          category: "Blankets",
          available: 25,
        }),
        expect.objectContaining({
          category: "Clothes",
          available: 20,
        }),
      ])
    );

    expect(body.data).not.toHaveProperty("locationId");
    expect(body.data).not.toHaveProperty("reserved");
  });

  it("ignores location filters for NGO requests", async () => {
    const response = await handler(
      createEvent(
        {
          sub: "ngo-123",
          "cognito:groups": "NGO",
        },
        {
          locationId: "LOC-01",
        }
      )
    );

    expect(response.statusCode).toBe(200);

    expect(getInventory).toHaveBeenCalledWith({
      status: "AVAILABLE",
    });

    expect(getInventorySummary).not.toHaveBeenCalled();
    expect(parseBody(response).data.totalAvailable).toBe(45);
  });

  it("passes location filters to Admin summary requests", async () => {
    const response = await handler(
      createEvent(
        {
          sub: "admin-123",
          "cognito:groups": "ADMIN",
        },
        {
          locationId: "LOC-01",
        }
      )
    );

    expect(response.statusCode).toBe(200);
    expect(getInventorySummary).toHaveBeenCalledWith({
      locationId: "LOC-01",
    });
  });

  it("returns 400 for an invalid location filter", async () => {
    const response = await handler(
      createEvent(
        {
          sub: "admin-123",
          "cognito:groups": "ADMIN",
        },
        {
          locationId: " ",
        }
      )
    );

    expect(response.statusCode).toBe(400);
    expect(getInventorySummary).not.toHaveBeenCalled();
  });

  it("returns 400 for unknown query parameters", async () => {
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
    expect(getInventorySummary).not.toHaveBeenCalled();
    expect(getInventory).not.toHaveBeenCalled();
  });

  it("maps typed domain errors to their HTTP status and code", async () => {
    getInventorySummary.mockRejectedValue(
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
    getInventorySummary.mockRejectedValue(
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
