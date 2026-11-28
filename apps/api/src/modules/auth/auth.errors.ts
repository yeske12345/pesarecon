import { AppError, ERROR_CODES } from "@pesarecon/shared";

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
