import { z } from "zod";

export const apiErrorDetailSchema = z.object({
  path: z.string().optional(),
  message: z.string(),
  code: z.string().optional(),
});

export const apiErrorBodySchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
    requestId: z.string().uuid().optional(),
  }),
});

export const apiSuccessBodySchema = <T extends z.ZodTypeAny>(dataSchema: T) =>
  z.object({
    data: dataSchema,
    meta: z.record(z.string(), z.unknown()).optional(),
  });

export const healthCheckDataSchema = z.object({
  status: z.literal("ok"),
  service: z.string(),
  version: z.string(),
  environment: z.string(),
  timestamp: z.string().datetime({ offset: true }),
  uptimeSeconds: z.number().nonnegative(),
});

export const readinessDataSchema = z.object({
  status: z.enum(["ok", "unavailable"]),
  service: z.string(),
  version: z.string(),
  environment: z.string(),
  timestamp: z.string().datetime({ offset: true }),
  checks: z.object({
    database: z.object({
      status: z.enum(["up", "down", "not_configured"]),
      latencyMs: z.number().nonnegative().optional(),
      message: z.string().optional(),
    }),
  }),
});

export type ApiErrorBodyInput = z.infer<typeof apiErrorBodySchema>;
