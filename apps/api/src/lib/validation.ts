import { ValidationError } from "@pesarecon/shared";
import { z, type ZodError, type ZodTypeAny } from "zod";

export interface ValidationIssue {
  path: string;
  message: string;
  code: string;
}

export function formatZodIssues(error: ZodError): ValidationIssue[] {
  return error.issues.map((issue) => ({
    path: issue.path.join("."),
    message: issue.message,
    code: issue.code,
  }));
}

/**
 * Request validation convention:
 *   - routes parse params, query and body with Zod before calling services;
 *   - failures become a ValidationError and the central error handler returns
 *     the consistent 400 response shape.
 */
export function parseWithSchema<TSchema extends ZodTypeAny>(
  schema: TSchema,
  value: unknown,
  label: string
): z.infer<TSchema> {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new ValidationError(`Invalid ${label}.`, formatZodIssues(result.error));
  }

  return result.data as z.infer<TSchema>;
}

export function parseParams<TSchema extends ZodTypeAny>(
  schema: TSchema,
  value: unknown
): z.infer<TSchema> {
  return parseWithSchema(schema, value, "route parameters");
}

export function parseQuery<TSchema extends ZodTypeAny>(
  schema: TSchema,
  value: unknown
): z.infer<TSchema> {
  return parseWithSchema(schema, value, "query parameters");
}

export function parseBody<TSchema extends ZodTypeAny>(
  schema: TSchema,
  value: unknown
): z.infer<TSchema> {
  return parseWithSchema(schema, value, "request body");
}
