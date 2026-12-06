import type { ApiErrorBody } from "../contracts/api.js";

/**
 * Stable, machine-readable error codes. Clients should branch on `code`, not
 * on the human-readable message.
 */
export const ERROR_CODES = {
  BAD_REQUEST: "BAD_REQUEST",
  VALIDATION_ERROR: "VALIDATION_ERROR",
  UNAUTHORIZED: "UNAUTHORIZED",
  FORBIDDEN: "FORBIDDEN",
  NOT_FOUND: "NOT_FOUND",
  CONFLICT: "CONFLICT",
  RATE_LIMITED: "RATE_LIMITED",
  PAYLOAD_TOO_LARGE: "PAYLOAD_TOO_LARGE",
  INTERNAL_ERROR: "INTERNAL_ERROR",
  SERVICE_UNAVAILABLE: "SERVICE_UNAVAILABLE",
} as const;

export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];

export interface AppErrorOptions {
  code?: ErrorCode;
  statusCode?: number;
  details?: unknown;
  cause?: unknown;
}

/**
 * Base class for expected application failures. The API error handler maps
 * these to a consistent response body without leaking stack traces or internal
 * database errors.
 */
export class AppError extends Error {
  readonly code: ErrorCode;
  readonly statusCode: number;
  readonly details?: unknown;
  readonly isOperational = true;

  constructor(message: string, options: AppErrorOptions = {}) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = "AppError";
    this.code = options.code ?? ERROR_CODES.INTERNAL_ERROR;
    this.statusCode = options.statusCode ?? 500;
    this.details = options.details;
  }
}

export class ValidationError extends AppError {
  constructor(message = "The request is invalid.", details?: unknown) {
    super(message, {
      code: ERROR_CODES.VALIDATION_ERROR,
      statusCode: 400,
      details,
    });
    this.name = "ValidationError";
  }
}

export class PayloadTooLargeError extends AppError {
  constructor(message = "The uploaded file exceeds the allowed size.") {
    super(message, { code: ERROR_CODES.PAYLOAD_TOO_LARGE, statusCode: 413 });
    this.name = "PayloadTooLargeError";
  }
}

export class RateLimitedError extends AppError {
  constructor(message = "Too many requests. Try again later.") {
    super(message, { code: ERROR_CODES.RATE_LIMITED, statusCode: 429 });
    this.name = "RateLimitedError";
  }
}

export class NotFoundError extends AppError {
  constructor(message = "The requested resource was not found.", details?: unknown) {
    super(message, { code: ERROR_CODES.NOT_FOUND, statusCode: 404, details });
    this.name = "NotFoundError";
  }
}

export class ConflictError extends AppError {
  constructor(message = "The request conflicts with the current state.", details?: unknown) {
    super(message, { code: ERROR_CODES.CONFLICT, statusCode: 409, details });
    this.name = "ConflictError";
  }
}

export class ServiceUnavailableError extends AppError {
  constructor(message = "The service is temporarily unavailable.", details?: unknown) {
    super(message, { code: ERROR_CODES.SERVICE_UNAVAILABLE, statusCode: 503, details });
    this.name = "ServiceUnavailableError";
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}

/**
 * Converts an expected application error into the public API error shape.
 * Internal error details are never included for 5xx responses.
 */
export function toApiErrorBody(error: AppError, requestId?: string): ApiErrorBody {
  const body: ApiErrorBody = {
    error: {
      code: error.code,
      message: error.message,
    },
  };

  if (error.statusCode < 500 && error.details !== undefined) {
    body.error.details = error.details;
  }

  if (requestId) {
    body.error.requestId = requestId;
  }

  return body;
}
