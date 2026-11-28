import "fastify";

export interface AuthContext {
  userId: string;
  sessionId: string;
}

export interface PublicUser {
  id: string;
  email: string;
  fullName: string;
  isActive: boolean;
  createdAt: string;
}

export interface AuthSessionSummary {
  id: string;
  expiresAt: string;
}

declare module "fastify" {
  interface FastifyRequest {
    auth?: AuthContext;
  }
}
