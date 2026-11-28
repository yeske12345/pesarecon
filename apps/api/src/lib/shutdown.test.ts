import { describe, expect, it } from "vitest";
import { runShutdown } from "./shutdown.js";

describe("graceful shutdown", () => {
  it("runs tasks in order and records completion", async () => {
    const order: string[] = [];
    const result = await runShutdown(
      [
        {
          name: "http",
          run: async () => {
            order.push("http");
          },
        },
        {
          name: "database",
          run: async () => {
            order.push("database");
          },
        },
      ],
      1_000
    );

    expect(order).toEqual(["http", "database"]);
    expect(result).toEqual({ completed: ["http", "database"], errors: [], timedOut: false });
  });

  it("continues after a failed task and records the error", async () => {
    const result = await runShutdown(
      [
        {
          name: "http",
          run: async () => {
            throw new Error("close failed");
          },
        },
        { name: "database", run: async () => {} },
      ],
      1_000
    );

    expect(result.completed).toEqual(["database"]);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]?.name).toBe("http");
    expect(result.timedOut).toBe(false);
  });

  it("stops waiting when the deadline expires", async () => {
    const result = await runShutdown(
      [{ name: "stuck", run: () => new Promise<void>(() => {}) }],
      10
    );

    expect(result.timedOut).toBe(true);
    expect(result.completed).toEqual([]);
  });
});
