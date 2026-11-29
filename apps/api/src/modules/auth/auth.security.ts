import type { preHandlerHookHandler } from "fastify";
import { ForbiddenError } from "./auth.errors.js";

/**
 * Browser CSRF guard for cookie-backed auth mutations. SameSite=Lax is the
 * first layer; Fetch Metadata and an exact Origin/Host/Protocol comparison
 * reject cross-site browser requests. Non-browser clients may omit Origin.
 */
export const enforceSameOrigin: preHandlerHookHandler = async (request) => {
  if (["GET", "HEAD", "OPTIONS"].includes(request.method)) return;

  if (request.headers["sec-fetch-site"] === "cross-site") {
    throw new ForbiddenError("Cross-origin authentication requests are not allowed.");
  }

  const origin = request.headers.origin;
  if (!origin) return;

  const host = request.headers.host;
  try {
    const parsedOrigin = new URL(origin);
    const expectedProtocol = `${request.protocol}:`;
    if (
      !host ||
      parsedOrigin.host.toLowerCase() !== host.toLowerCase() ||
      parsedOrigin.protocol !== expectedProtocol
    ) {
      throw new ForbiddenError("Cross-origin authentication requests are not allowed.");
    }
  } catch (error) {
    if (error instanceof ForbiddenError) throw error;
    throw new ForbiddenError("Cross-origin authentication requests are not allowed.");
  }
};
