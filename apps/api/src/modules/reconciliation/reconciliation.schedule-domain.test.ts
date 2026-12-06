import { describe, expect, it } from "vitest";
import { computeNextRunAt } from "./reconciliation.schedule-domain.js";

describe("reconciliation schedule next-run calculation", () => {
  it("computes the next weekly occurrence in the business timezone", () => {
    // Friday 2026-12-04 10:00 Nairobi. Next Monday 07:00 Nairobi = 04:00 UTC.
    const next = computeNextRunAt({ cadence: "WEEKLY", timeOfDay: "07:00", dayOfWeek: 1, dayOfMonth: null }, "Africa/Nairobi", new Date("2026-12-04T07:00:00.000Z"));
    expect(next.toISOString()).toBe("2026-12-07T04:00:00.000Z");
  });

  it("uses today's occurrence when it is still ahead", () => {
    const next = computeNextRunAt({ cadence: "DAILY", timeOfDay: "18:30", dayOfWeek: null, dayOfMonth: null }, "Africa/Nairobi", new Date("2026-12-04T07:00:00.000Z"));
    expect(next.toISOString()).toBe("2026-12-04T15:30:00.000Z");
  });

  it("rolls a passed daily time to tomorrow", () => {
    const next = computeNextRunAt({ cadence: "DAILY", timeOfDay: "06:00", dayOfWeek: null, dayOfMonth: null }, "Africa/Nairobi", new Date("2026-12-04T07:00:00.000Z"));
    expect(next.toISOString()).toBe("2026-12-05T03:00:00.000Z");
  });

  it("computes monthly occurrences on the configured day", () => {
    const next = computeNextRunAt({ cadence: "MONTHLY", timeOfDay: "07:00", dayOfWeek: null, dayOfMonth: 15 }, "Africa/Nairobi", new Date("2026-12-04T07:00:00.000Z"));
    expect(next.toISOString()).toBe("2026-12-15T04:00:00.000Z");
  });

  it("rejects invalid timing combinations", () => {
    expect(() => computeNextRunAt({ cadence: "WEEKLY", timeOfDay: "07:00", dayOfWeek: null, dayOfMonth: null }, "Africa/Nairobi", new Date())).toThrow(RangeError);
    expect(() => computeNextRunAt({ cadence: "DAILY", timeOfDay: "25:00", dayOfWeek: null, dayOfMonth: null }, "Africa/Nairobi", new Date())).toThrow(RangeError);
    expect(() => computeNextRunAt({ cadence: "DAILY", timeOfDay: "07:00", dayOfWeek: 1, dayOfMonth: null }, "Not/AZone", new Date())).toThrow(RangeError);
  });
});
