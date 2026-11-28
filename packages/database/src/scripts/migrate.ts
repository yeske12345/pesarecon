import { fileURLToPath } from "node:url";
import { createDatabase } from "../client.js";
import { runMigrations } from "../migrate.js";

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  console.error("DATABASE_URL is required to run database migrations.");
  process.exit(1);
}

const client = createDatabase({ url: databaseUrl });
const migrationsFolder = fileURLToPath(new URL("../migrations", import.meta.url));

try {
  await runMigrations(client.db, migrationsFolder);
  console.log("Database migrations applied successfully.");
} catch (error) {
  console.error("Database migration failed.");
  console.error(error);
  process.exitCode = 1;
} finally {
  await client.close();
}
