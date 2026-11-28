import { migrate } from "drizzle-orm/postgres-js/migrator";
import type { Database } from "./client.js";

/**
 * Applies version-controlled Drizzle migrations from the supplied folder.
 * Callers are responsible for running this against the intended database.
 */
export async function runMigrations(
  db: Database,
  migrationsFolder: string
): Promise<void> {
  await migrate(db, { migrationsFolder });
}
