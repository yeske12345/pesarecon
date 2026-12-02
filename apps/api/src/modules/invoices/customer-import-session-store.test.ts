import { describe, expect, it } from "vitest";
import { createCustomerImportSessionStore } from "./customer-import-session-store.js";

function sessionInput(overrides: { businessId?: string; userId?: string } = {}) {
  return {
    businessId: overrides.businessId ?? "business-1",
    userId: overrides.userId ?? "user-1",
    filename: "customers.csv",
    format: "CSV" as const,
    worksheetName: null,
    headers: ["Customer Name"],
    rows: [{ rowNumber: 2, values: ["Jane"] }],
  };
}

describe("customer import session store", () => {
  it("scopes previews to the business and user and expires them", () => {
    let now = 1_000;
    const store = createCustomerImportSessionStore({ ttlMs: 1_000, now: () => now });
    const session = store.create(sessionInput());
    expect(store.get(session.token, "business-1", "user-1")).toMatchObject({ token: session.token, totalRows: 1 });
    expect(store.get(session.token, "business-2", "user-1")).toBeNull();
    expect(store.get(session.token, "business-1", "user-2")).toBeNull();
    now = 2_001;
    expect(store.get(session.token, "business-1", "user-1")).toBeNull();
    expect(store.size).toBe(0);
  });

  it("bounds the number of retained previews", () => {
    const store = createCustomerImportSessionStore({ maxSessions: 2 });
    const first = store.create(sessionInput());
    const second = store.create(sessionInput());
    store.create(sessionInput());
    expect(store.size).toBe(2);
    expect(store.get(first.token, "business-1", "user-1")).toBeNull();
    expect(store.get(second.token, "business-1", "user-1")).not.toBeNull();
  });
});
