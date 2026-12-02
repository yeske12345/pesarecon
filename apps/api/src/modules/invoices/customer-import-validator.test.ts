import { describe, expect, it } from "vitest";
import {
  classifyCustomerImportRows,
  customerContactKeySet,
  normalizeCustomerImportRow,
  suggestCustomerImportMapping,
  validateCustomerImportMapping,
} from "./customer-import-validator.js";

describe("customer import validation", () => {
  it("suggests common customer-list headers", () => {
    expect(suggestCustomerImportMapping(["Customer Name", "Phone Number", "Email Address", "Customer Reference"])).toEqual({ name: 0, phone: 1, email: 2, externalReference: 3 });
  });

  it("requires a name mapping and prevents mapping one column twice", () => {
    expect(validateCustomerImportMapping({ name: null, phone: null, email: null, externalReference: null }, ["Name"])).toHaveLength(1);
    expect(validateCustomerImportMapping({ name: 0, phone: 0, email: null, externalReference: null }, ["Name"])).toHaveLength(1);
  });

  it("normalizes valid customer rows and rejects missing names or invalid emails", () => {
    expect(normalizeCustomerImportRow([" Jane Wanjiku ", "0712345678", "JANE@example.test", "C-001"], { name: 0, phone: 1, email: 2, externalReference: 3 }, 2)).toMatchObject({ ok: true, data: { rowNumber: 2, name: "Jane Wanjiku", email: "jane@example.test", externalReference: "C-001" } });
    expect(normalizeCustomerImportRow(["", "", "bad-email", ""], { name: 0, phone: 1, email: 2, externalReference: 3 }, 3)).toMatchObject({ ok: false });
  });

  it("skips existing and repeated customers using reference, email or phone, never name alone", () => {
    const existing = customerContactKeySet([{ externalReference: "C-001", email: "jane@example.test", phone: "0712345678" }]);
    const result = classifyCustomerImportRows([
      { rowNumber: 2, name: "Different Name", phone: null, email: null, externalReference: "C-001" },
      { rowNumber: 3, name: "Jane", phone: null, email: "jane@example.test", externalReference: null },
      { rowNumber: 4, name: "Another Jane", phone: "0712345678", email: null, externalReference: null },
      { rowNumber: 5, name: "Jane Wanjiku", phone: null, email: null, externalReference: null },
      { rowNumber: 6, name: "Jane Wanjiku", phone: null, email: null, externalReference: null },
    ], existing);
    expect(result.accepted.map((row) => row.rowNumber)).toEqual([5, 6]);
    expect(result.duplicates.map((row) => row.rowNumber)).toEqual([2, 3, 4]);
  });

  it("treats any matching reference, email or phone as a duplicate", () => {
    const existing = customerContactKeySet([{ externalReference: "C-001", email: "jane@example.test", phone: "0712345678" }]);
    const result = classifyCustomerImportRows([
      { rowNumber: 2, name: "Same Email New Reference", phone: null, email: "JANE@example.test", externalReference: "C-NEW" },
      { rowNumber: 3, name: "Same Phone New Reference", phone: "254712345678", email: null, externalReference: "C-OTHER" },
    ], existing);
    expect(result.accepted).toHaveLength(0);
    expect(result.duplicates.map((row) => row.rowNumber)).toEqual([2, 3]);
  });
});
