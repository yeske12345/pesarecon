import {
  ERROR_CODES,
  ValidationError,
  ConflictError,
  isAppError,
  toApiErrorBody,
  type ErrorCode,
} from "@ujumu/shared";
import type { FastifyError, FastifyInstance } from "fastify";
import { ZodError } from "zod";
import { formatZodIssues } from "../lib/validation.js";

function codeForStatus(statusCode: number): ErrorCode {
  switch (statusCode) {
    case 400:
      return ERROR_CODES.BAD_REQUEST;
    case 401:
      return ERROR_CODES.UNAUTHORIZED;
    case 403:
      return ERROR_CODES.FORBIDDEN;
    case 404:
      return ERROR_CODES.NOT_FOUND;
    case 409:
      return ERROR_CODES.CONFLICT;
    case 413:
      return ERROR_CODES.PAYLOAD_TOO_LARGE;
    case 429:
      return ERROR_CODES.RATE_LIMITED;
    default:
      return ERROR_CODES.INTERNAL_ERROR;
  }
}

function isFastifyValidationError(error: FastifyError): boolean {
  return Array.isArray(error.validation) && error.validation.length > 0;
}

/**
 * Central error handler. Expected application errors are returned with their
 * public code and message. Unexpected errors are logged with the request ID
 * and returned as a generic 500 without stack traces or database details.
 */
export function registerErrorHandler(app: FastifyInstance): void {
  app.setErrorHandler((error: FastifyError, request, reply) => {
    const requestId = request.id;

    if (isAppError(error)) {
      return reply.status(error.statusCode).send(toApiErrorBody(error, requestId));
    }

    if (typeof error === "object" && error !== null && "code" in error && error.code === "P0001" &&
        "message" in error && typeof error.message === "string" && error.message.startsWith("Accounting period ")) {
      const conflict = new ConflictError("This accounting period is submitted for review or locked. An authorised reviewer must request changes or a workspace owner must reopen it before changing dated financial records.");
      return reply.status(conflict.statusCode).send(toApiErrorBody(conflict, requestId));
    }

    if (error instanceof ZodError) {
      const validationError = new ValidationError(
        "The request is invalid.",
        formatZodIssues(error)
      );
      return reply
        .status(validationError.statusCode)
        .send(toApiErrorBody(validationError, requestId));
    }

    if (isFastifyValidationError(error)) {
      const details = (error.validation ?? []).map((issue) => ({
        path: issue.instancePath,
        message: issue.message,
        code: issue.keyword,
      }));
      const validationError = new ValidationError("The request is invalid.", details);
      return reply
        .status(validationError.statusCode)
        .send(toApiErrorBody(validationError, requestId));
    }

    const statusCode =
      typeof error.statusCode === "number" && error.statusCode >= 400 && error.statusCode < 500
        ? error.statusCode
        : 500;

    if (statusCode >= 500) {
      request.log.error({ err: error, requestId }, "Unhandled request error");
    }

    return reply.status(statusCode).send({
      error: {
        code: codeForStatus(statusCode),
        message:
          statusCode >= 500
            ? "An unexpected error occurred."
            : error.message || "The request could not be processed.",
        requestId,
      },
    });
  });

  app.setNotFoundHandler((request, reply) => {
    return reply.status(404).send({
      error: {
        code: ERROR_CODES.NOT_FOUND,
        message: "Route not found.",
        requestId: request.id,
      },
    });
  });
}
