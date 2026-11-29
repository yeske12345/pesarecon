import type { DatabaseClient } from "@ujumu/database";
import type { Env } from "../config/env.js";

declare module "fastify" {
  interface FastifyInstance {
    config: Env;
    db: DatabaseClient | null;
  }
}

export {};
