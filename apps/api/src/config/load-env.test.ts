import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadEnvFiles, parseEnvFile } from "./load-env.js";

const createdDirectories: string[] = [];
const createdKeys: string[] = [];

afterEach(() => {
  for (const key of createdKeys.splice(0)) delete process.env[key];
  for (const directory of createdDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

describe("env file loading", () => {
  it("parses comments, exports, blank lines and quoted values", () => {
    expect(
      parseEnvFile(
        [
          "# comment",
          "",
          "PLAIN=value",
          "export EXPORTED=yes",
          'QUOTED="hello world"',
          "SINGLE='literal value'",
          "INVALID LINE",
          "1INVALID=x",
        ].join("\n")
      )
    ).toEqual({
      PLAIN: "value",
      EXPORTED: "yes",
      QUOTED: "hello world",
      SINGLE: "literal value",
    });
  });

  it("loads values without overriding existing process variables", () => {
    const directory = mkdtempSync(join(tmpdir(), "pesarecon-env-"));
    createdDirectories.push(directory);

    const key = `PESARECON_TEST_${Date.now()}`;
    const existingKey = `${key}_EXISTING`;
    createdKeys.push(key, existingKey);

    writeFileSync(join(directory, ".env"), `${key}=from-file\n${existingKey}=from-file\n`);
    process.env[existingKey] = "from-process";

    const loaded = loadEnvFiles(directory);

    expect(loaded).toContain(join(directory, ".env"));
    expect(process.env[key]).toBe("from-file");
    expect(process.env[existingKey]).toBe("from-process");
  });
});
