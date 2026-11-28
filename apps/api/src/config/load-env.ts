import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Minimal `.env` parser. Supports comments, `export KEY=value`, blank lines and
 * single- or double-quoted values. It deliberately does not expand variables.
 */
export function parseEnvFile(content: string): Record<string, string> {
  const values: Record<string, string> = {};

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.length === 0 || line.startsWith("#")) continue;

    const withoutExport = line.startsWith("export ") ? line.slice(7).trim() : line;
    const separator = withoutExport.indexOf("=");
    if (separator <= 0) continue;

    const key = withoutExport.slice(0, separator).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;

    let value = withoutExport.slice(separator + 1).trim();
    const quote = value[0];

    if ((quote === '"' || quote === "'") && value.endsWith(quote)) {
      value = value.slice(1, -1);
      if (quote === '"') {
        value = value
          .replace(/\\n/g, "\n")
          .replace(/\\r/g, "\r")
          .replace(/\\t/g, "\t")
          .replace(/\\"/g, '"');
      }
    }

    values[key] = value;
  }

  return values;
}

/**
 * Loads `.env` files without adding a runtime dependency. Existing process
 * variables always win. Missing files are ignored.
 *
 * Candidates are checked in order:
 *   1. ENV_FILE, when explicitly set
 *   2. <cwd>/.env
 *   3. <cwd>/../../.env   (running from apps/api)
 *   4. <cwd>/../.env      (running from a package)
 */
export function loadEnvFiles(cwd: string = process.cwd()): string[] {
  const candidates = [
    process.env.ENV_FILE,
    resolve(cwd, ".env"),
    resolve(cwd, "../../.env"),
    resolve(cwd, "../.env"),
  ].filter((path): path is string => typeof path === "string" && path.length > 0);

  const loaded: string[] = [];
  const seen = new Set<string>();

  for (const candidate of candidates) {
    if (seen.has(candidate)) continue;
    seen.add(candidate);

    if (!existsSync(candidate)) continue;

    const parsed = parseEnvFile(readFileSync(candidate, "utf8"));
    for (const [key, value] of Object.entries(parsed)) {
      if (process.env[key] === undefined) {
        process.env[key] = value;
      }
    }

    loaded.push(candidate);
  }

  return loaded;
}
