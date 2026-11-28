import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function collectTypeScriptFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = join(directory, entry.name);
    if (entry.isDirectory()) {
      return collectTypeScriptFiles(fullPath);
    }
    return entry.name.endsWith(".ts") ? [fullPath] : [];
  });
}

describe("reconciliation package purity", () => {
  it("does not import application infrastructure or other workspace packages", () => {
    const forbidden = [
      "fastify",
      "drizzle-orm",
      "postgres",
      "react",
      "@pesarecon/api",
      "@pesarecon/database",
      "@pesarecon/shared",
    ];

    const violations: string[] = [];
    for (const file of collectTypeScriptFiles(resolve(packageRoot, "src"))) {
      if (file.endsWith(".test.ts")) continue;
      const source = readFileSync(file, "utf8");
      for (const dependency of forbidden) {
        const pattern = new RegExp(`from\\s+["']${dependency.replace("/", "\\/")}["']`);
        if (pattern.test(source)) {
          violations.push(`${file} imports ${dependency}`);
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it("exposes only placeholder module statuses in this milestone", async () => {
    const reconciliation = await import("./index.js");
    expect(reconciliation.MATCHING_MODULE_STATUS).toBe("not_implemented");
    expect(reconciliation.ALLOCATION_MODULE_STATUS).toBe("not_implemented");
    expect(reconciliation.CANDIDATES_MODULE_STATUS).toBe("not_implemented");
    expect(reconciliation.RULES_MODULE_STATUS).toBe("not_implemented");
  });
});
