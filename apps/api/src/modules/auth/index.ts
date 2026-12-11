export { default as authRoutes, type AuthRoutesOptions } from "./auth.routes.js";
export {
  createAuthService,
  type AuthService,
  type AuthServiceOptions,
  type AuthSessionResult,
  type PasswordResetEmailSender,
} from "./auth.service.js";
export {
  createPostgresAuthRepository,
  type AuthRepository,
  type AuthSessionRecord,
  type AuthUserRecord,
  type SessionWithUserRecord,
} from "./auth.repository.js";
export { UnauthorizedError } from "./auth.errors.js";
export {
  forgotPasswordBodySchema,
  loginBodySchema,
  registerBodySchema,
  resetPasswordBodySchema,
  type ForgotPasswordBody,
  type LoginBody,
  type RegisterBody,
  type ResetPasswordBody,
} from "./auth.schemas.js";
export { hashPassword, verifyPassword } from "./password.js";
export {
  DEFAULT_SESSION_TTL_MS,
  generateSessionToken,
  hashSessionToken,
} from "./session.js";
export {
  SESSION_COOKIE_NAME,
  buildClearSessionCookie,
  buildSessionCookie,
  getSessionTokenFromCookies,
  parseCookies,
} from "./cookies.js";
