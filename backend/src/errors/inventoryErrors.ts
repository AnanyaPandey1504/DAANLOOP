
export type InventoryErrorCode =
  | "INVENTORY_NOT_FOUND"
  | "INVENTORY_VALIDATION_ERROR"
  | "INSUFFICIENT_STOCK"
  | "RESERVATION_CONFLICT"
  | "RESERVATION_TRANSACTION_CONFLICT"
  | "INVENTORY_VERSION_CONFLICT"
  | "INVENTORY_OPERATION_FAILED"
  | "DELIVERY_TRANSITION_CONFLICT"
  | "DELIVERY_TRANSITION_TRANSACTION_CONFLICT";

export class InventoryDomainError extends Error {
  readonly code: InventoryErrorCode;
  readonly statusCode: number;

  constructor(
    message: string,
    code: InventoryErrorCode,
    statusCode: number,
    options?: ErrorOptions
  ) {
    super(message, options);

    this.name = new.target.name;
    this.code = code;
    this.statusCode = statusCode;

    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class InventoryValidationError extends InventoryDomainError {
  constructor(message: string) {
    super(message, "INVENTORY_VALIDATION_ERROR", 400);
  }
}

export class InventoryNotFoundError extends InventoryDomainError {
  constructor(message = "Inventory item not found") {
    super(message, "INVENTORY_NOT_FOUND", 404);
  }
}

export class InsufficientStockError extends InventoryDomainError {
  constructor(message = "Insufficient available stock") {
    super(message, "INSUFFICIENT_STOCK", 409);
  }
}

export class ReservationConflictError extends InventoryDomainError {
  constructor(
    message = "This request ID has already been used with different allocations."
  ) {
    super(message, "RESERVATION_CONFLICT", 409);
  }
}

export class ReservationTransactionConflictError extends InventoryDomainError {
  constructor(
    message = "Inventory changed during reservation. Please retry."
  ) {
    super(message, "RESERVATION_TRANSACTION_CONFLICT", 409);
  }
}

export class InventoryVersionConflictError extends InventoryDomainError {
  constructor(
    message = "Inventory version conflict. Please refresh and retry."
  ) {
    super(message, "INVENTORY_VERSION_CONFLICT", 409);
  }
}

/**
 * The same delivery transition ID was reused with different input.
 */
export class DeliveryTransitionConflictError extends InventoryDomainError {
  constructor(
    message = "This delivery transition already exists with different input."
  ) {
    super(message, "DELIVERY_TRANSITION_CONFLICT", 409);
  }
}

/**
 * A conditional or transactional inventory transition failed.
 */
export class DeliveryTransitionTransactionConflictError extends InventoryDomainError {
  constructor(
    message = "Inventory changed during the delivery transition. Please retry."
  ) {
    super(message, "DELIVERY_TRANSITION_TRANSACTION_CONFLICT", 409);
  }
}

export class InventoryOperationError extends InventoryDomainError {
  constructor(message = "Inventory operation failed", cause?: unknown) {
    super(
      message,
      "INVENTORY_OPERATION_FAILED",
      500,
      cause === undefined ? undefined : { cause }
    );
  }
}
