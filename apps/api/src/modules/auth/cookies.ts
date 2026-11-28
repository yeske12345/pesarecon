export const SESSION_COOKIE_NAME = "pesarecon_session";

export interface SessionCookieOptions {
  secure: boolean;
  maxAgeSeconds: number;
  cookieName?: string;
}

export interface ClearSessionCookieOptions {
  secure: boolean;
  cookieName?: string;
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function parseCookies(
  cookieHeader: string | string[] | undefined
): Record<string, string> {
  if (!cookieHeader) {
    return {};
  }

  const headerValue = Array.isArray(cookieHeader) ? cookieHeader.join("; ") : cookieHeader;
  const cookies: Record<string, string> = {};

  for (const segment of headerValue.split(";")) {
    const trimmed = segment.trim();
    if (!trimmed) continue;

    const separatorIndex = trimmed.indexOf("=");
    if (separatorIndex <= 0) continue;

    const name = trimmed.slice(0, separatorIndex).trim();
    const rawValue = trimmed.slice(separatorIndex + 1).trim();
    if (!name) continue;

    cookies[name] = safeDecode(rawValue);
  }

  return cookies;
}

export function getSessionTokenFromCookies(
  cookieHeader: string | string[] | undefined,
  cookieName = SESSION_COOKIE_NAME
): string | null {
  const cookies = parseCookies(cookieHeader);
  const token = cookies[cookieName];
  if (!token || token.trim().length === 0) {
    return null;
  }

  return token;
}

export function buildSessionCookie(
  token: string,
  options: SessionCookieOptions
): string {
  const cookieName = options.cookieName ?? SESSION_COOKIE_NAME;
  const maxAge = Math.max(0, Math.floor(options.maxAgeSeconds));

  const attributes = [
    `${cookieName}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAge}`,
  ];

  if (options.secure) {
    attributes.push("Secure");
  }

  return attributes.join("; ");
}

export function buildClearSessionCookie(options: ClearSessionCookieOptions): string {
  const cookieName = options.cookieName ?? SESSION_COOKIE_NAME;

  const attributes = [
    `${cookieName}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=0",
    "Expires=Thu, 01 Jan 1970 00:00:00 GMT",
  ];

  if (options.secure) {
    attributes.push("Secure");
  }

  return attributes.join("; ");
}
