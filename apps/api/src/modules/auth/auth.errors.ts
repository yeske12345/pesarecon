import { AppError, ERROR_CODES } from "@ujumu/shared";

export class ForbiddenError extends AppError {
  constructor(message = "This action is not allowed.") {
    super(message, { code: ERROR_CODES.FORBIDDEN, statusCode: 403 });
    this.name = "ForbiddenError";
  }
}

export class RateLimitError extends AppError {
  constructor(retryAfterSeconds: number) {
    super("Too many authentication attempts. Try again later.", {
      code: ERROR_CODES.RATE_LIMITED,
      statusCode: 429,
      details: { retryAfterSeconds },
    });
    this.name = "RateLimitError";
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = "Authentication required.", details?: unknown) {
    super(message, {
      code: ERROR_CODES.UNAUTHORIZED,
      statusCode: 401,
      details,
    });
    this.name = "UnauthorizedError";
  }
}
