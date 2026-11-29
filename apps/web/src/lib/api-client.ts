const API_BASE = "/api/v1";

interface ApiErrorPayload {
  error?: { code?: string; message?: string };
}

export class ApiClientError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string
  ) {
    super(message);
    this.name = "ApiClientError";
  }
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !(init.body instanceof FormData) && !headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
    credentials: "include",
  });

  let payload: (ApiErrorPayload & { data?: T }) | undefined;
  try {
    payload = (await response.json()) as ApiErrorPayload & { data?: T };
  } catch {
    payload = undefined;
  }

  if (!response.ok) {
    throw new ApiClientError(
      payload?.error?.message ?? "The request could not be completed.",
      response.status,
      payload?.error?.code
    );
  }

  return payload?.data as T;
}
