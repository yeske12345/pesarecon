/**
 * Public API response conventions shared by the backend and future clients.
 *
 * Success responses use `{ data, meta? }`. Error responses use
 * `{ error: { code, message, details?, requestId? } }`.
 */

export interface ApiErrorDetail {
  path?: string;
  message: string;
  code?: string;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
    requestId?: string;
  };
}

export interface ApiSuccessBody<T> {
  data: T;
  meta?: Record<string, unknown>;
}

export type ApiResponse<T> = ApiSuccessBody<T> | ApiErrorBody;

export interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface HealthCheckData {
  status: "ok";
  service: string;
  version: string;
  environment: string;
  timestamp: string;
  uptimeSeconds: number;
}

export interface ReadinessCheck {
  status: "up" | "down" | "not_configured";
  latencyMs?: number;
  message?: string;
}

export interface ReadinessData {
  status: "ok" | "unavailable";
  service: string;
  version: string;
  environment: string;
  timestamp: string;
  checks: {
    database: ReadinessCheck;
  };
}
