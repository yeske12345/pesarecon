import { describe, expect, it } from "vitest";
import type { CustomerColumnMapping } from "@ujumu/shared";
import { createCustomerImportsService, type CustomerImportsRepository } from "./customer-imports.service.js";

describe("customer imports service", () => {
  it("previews, validates and confirms only valid non-duplicate customers", async () => {
    const stored: Array<{ name: string; phone: string | null; email: string | null; externalReference: string | null }> = [];
    const repository: CustomerImportsRepository = {
      async canImportForBusiness() { return true; },
      async listCustomerIdentities() { return [{ externalReference: "C-OLD", email: "existing@example.test", phone: "0711111111" }]; },
      async insertValidCustomers({ candidates }) {
        stored.push(...candidates.map(({ data }) => data));
        return { importedRows: candidates.length };
      },
    };
    const service = createCustomerImportsService(repository, { maxFileSizeBytes: 1024 * 1024, maxRows: 100, maxColumns: 20 });
    const upload = await service.previewFile({ businessId: "business-1", userId: "user-1", filename: "customers.csv", buffer: Buffer.from("Customer Name,Phone,Email,Customer Reference\nJane Wanjiku,0722222222,jane@example.test,C-001\nExisting Customer,0711111111,,\nBroken,,invalid-email,\n") });
    const mapping = upload.suggestedMapping as CustomerColumnMapping;
    const preview = await service.validateImport({ businessId: "business-1", userId: "user-1", token: upload.token, mapping });
    expect(preview).toMatchObject({ totalRows: 3, validRows: 1, duplicateRows: 1, rejectedRows: 1 });
    expect(preview.previewRows.map((row) => row.status)).toEqual(["VALID", "DUPLICATE", "REJECTED"]);
    const confirmed = await service.confirmImport({ businessId: "business-1", userId: "user-1", token: upload.token, mapping });
    expect(confirmed).toMatchObject({ totalRows: 3, importedRows: 1, duplicateRows: 1, rejectedRows: 1 });
    expect(stored).toHaveLength(1);
    await expect(service.validateImport({ businessId: "business-1", userId: "user-1", token: upload.token, mapping })).rejects.toThrow(/expired|could not be found/i);
  });

  it("scopes temporary previews to the user and business", async () => {
    const repository: CustomerImportsRepository = {
      async canImportForBusiness() { return true; }, async listCustomerIdentities() { return []; },
      async insertValidCustomers({ candidates }) { return { importedRows: candidates.length }; },
    };
    const service = createCustomerImportsService(repository, { maxFileSizeBytes: 1024, maxRows: 10, maxColumns: 10 });
    const upload = await service.previewFile({ businessId: "business-1", userId: "user-1", filename: "customers.csv", buffer: Buffer.from("Name\nJane\n") });
    await expect(service.validateImport({ businessId: "business-2", userId: "user-1", token: upload.token, mapping: { name: 0 } })).rejects.toThrow(/expired|could not be found/i);
    await expect(service.validateImport({ businessId: "business-1", userId: "user-2", token: upload.token, mapping: { name: 0 } })).rejects.toThrow(/expired|could not be found/i);
  });
});
