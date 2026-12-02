import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildApp } from "../../app.js";
import { loadEnv } from "../../config/env.js";
import type { AuthService } from "../auth/auth.service.js";
import { SESSION_COOKIE_NAME } from "../auth/cookies.js";
import {
  findCustomerDuplicates,
  toCustomerImportIdentity,
  type CustomerImportIdentity,
} from "./customer-import-validator.js";
import {
  createCustomerImportsService,
  type CustomerImportIdentityRecord,
  type CustomerImportsRepository,
  type InsertValidCustomersInput,
} from "./customer-imports.service.js";

const businessId = "33333333-3333-4333-8333-333333333333";

function multipartUpload(filename = "customers.csv", mimetype = "text/csv", content = "Customer Name\nJane\n") {
  const boundary = `----Ujumu${randomUUID().replace(/-/g, "")}`;
  const body = Buffer.from([`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${mimetype}\r\n\r\n${content}\r\n`, `--${boundary}--\r\n`].join(""));
  return { body, contentType: `multipart/form-data; boundary=${boundary}` };
}

function setup(options: { identities?: CustomerImportIdentityRecord[]; allowedUsers?: string[] } = {}) {
  const repository: CustomerImportsRepository & { stored: Array<CustomerImportIdentityRecord & { name: string }>; identities: CustomerImportIdentityRecord[] } = {
    stored: [],
    identities: options.identities ?? [{ externalReference: "C-OLD", email: "existing@example.test", phone: "0711111111" }],
    async canImportForBusiness(id, userId) {
      return id === businessId && (options.allowedUsers ?? ["owner", "accountant"]).includes(userId);
    },
    async listCustomerIdentities(id, userId) {
      return (await this.canImportForBusiness(id, userId)) ? this.identities : null;
    },
    async insertValidCustomers(input: InsertValidCustomersInput) {
      if (!(await this.canImportForBusiness(input.businessId, input.userId))) return null;
      const existing: CustomerImportIdentity[] = this.identities.map((identity) => toCustomerImportIdentity(identity));
      const duplicates = new Set(findCustomerDuplicates(input.candidates, existing).map((duplicate) => duplicate.rowNumber));
      const accepted = input.candidates.filter((candidate) => !duplicates.has(candidate.rowNumber));
      for (const candidate of accepted) {
        const record = { name: candidate.data.name, phone: candidate.data.phone, email: candidate.data.email, externalReference: candidate.data.externalReference };
        this.identities.push(record);
        this.stored.push(record);
      }
      return { importedRows: accepted.length };
    },
  };
  const authService: AuthService = {
    async register() { throw new Error("Not used"); },
    async login() { throw new Error("Not used"); },
    async authenticateSession(token) {
      if (["owner", "viewer", "accountant", "other"].includes(token)) return { userId: token, sessionId: `session-${token}` };
      throw new Error("Invalid session");
    },
    async logout() {},
    async getCurrentUser() { throw new Error("Not used"); },
  };
  const service = createCustomerImportsService(repository, { maxFileSizeBytes: 10 * 1_024 * 1_024, maxRows: 1_000, maxColumns: 20 });
  return {
    repository,
    appPromise: buildApp({ env: loadEnv({ NODE_ENV: "test", LOG_LEVEL: "silent" }), logger: false, authService, customerImportsService: service }),
  };
}

const cookie = (token: string) => ({ cookie: `${SESSION_COOKIE_NAME}=${token}` });

describe("customer import routes", () => {
  it("uploads, previews, validates and confirms only valid non-duplicate customers", async () => {
    const { appPromise, repository } = setup();
    const app = await appPromise;
    try {
      const csv = [
        "Customer Name,Phone,Email,Customer Reference",
        "Jane Wanjiku,0722000001,jane@example.test,C-001",
        "Existing Customer,0711111111,,",
        "Broken Row,,not-an-email,",
        "Jane Again,,jane@example.test,",
        "Jane Wanjiku,,,",
      ].join("\n");
      const form = multipartUpload("customers.csv", "text/csv", csv);
      const upload = await app.inject({
        method: "POST",
        url: `/api/v1/businesses/${businessId}/customer-imports/preview`,
        headers: { ...cookie("owner"), "content-type": form.contentType },
        payload: form.body,
      });
      expect(upload.statusCode).toBe(201);
      const session = upload.json().data.import;
      expect(session).toMatchObject({ filename: "customers.csv", totalRows: 5, headers: ["Customer Name", "Phone", "Email", "Customer Reference"] });
      expect(session.suggestedMapping).toEqual({ name: 0, phone: 1, email: 2, externalReference: 3 });
      expect(session).not.toHaveProperty("rows");

      const validated = await app.inject({
        method: "POST",
        url: `/api/v1/businesses/${businessId}/customer-imports/validate`,
        headers: cookie("owner"),
        payload: { token: session.token, mapping: session.suggestedMapping },
      });
      expect(validated.statusCode).toBe(200);
      expect(validated.json().data).toMatchObject({ totalRows: 5, validRows: 2, duplicateRows: 2, rejectedRows: 1 });
      expect(validated.json().data.previewRows.map((row: { status: string }) => row.status)).toEqual(["VALID", "DUPLICATE", "REJECTED", "DUPLICATE", "VALID"]);

      const confirmed = await app.inject({
        method: "POST",
        url: `/api/v1/businesses/${businessId}/customer-imports/confirm`,
        headers: cookie("owner"),
        payload: { token: session.token, mapping: session.suggestedMapping },
      });
      expect(confirmed.statusCode).toBe(200);
      expect(confirmed.json().data.result).toEqual({ totalRows: 5, importedRows: 2, duplicateRows: 2, rejectedRows: 1 });
      expect(repository.stored).toHaveLength(2);
      expect(repository.stored.map((customer) => customer.name)).toEqual(["Jane Wanjiku", "Jane Wanjiku"]);

      const repeated = await app.inject({
        method: "POST",
        url: `/api/v1/businesses/${businessId}/customer-imports/confirm`,
        headers: cookie("owner"),
        payload: { token: session.token, mapping: session.suggestedMapping },
      });
      expect(repeated.statusCode).toBe(404);
    } finally {
      await app.close();
    }
  });

  it("prevents viewers and other users from previewing or confirming imports", async () => {
    const { appPromise } = setup();
    const app = await appPromise;
    try {
      const form = multipartUpload("customers.csv", "text/csv", "Customer Name\nJane\n");
      const viewerUpload = await app.inject({
        method: "POST",
        url: `/api/v1/businesses/${businessId}/customer-imports/preview`,
        headers: { ...cookie("viewer"), "content-type": form.contentType },
        payload: form.body,
      });
      expect(viewerUpload.statusCode).toBe(404);

      const ownerForm = multipartUpload("customers.csv", "text/csv", "Customer Name\nJane\n");
      const upload = await app.inject({
        method: "POST",
        url: `/api/v1/businesses/${businessId}/customer-imports/preview`,
        headers: { ...cookie("owner"), "content-type": ownerForm.contentType },
        payload: ownerForm.body,
      });
      const token = upload.json().data.import.token;
      const otherUser = await app.inject({
        method: "POST",
        url: `/api/v1/businesses/${businessId}/customer-imports/validate`,
        headers: cookie("other"),
        payload: { token, mapping: { name: 0 } },
      });
      expect(otherUser.statusCode).toBe(404);
    } finally {
      await app.close();
    }
  });

  it("requires a name mapping and rejects unsupported file types", async () => {
    const { appPromise } = setup();
    const app = await appPromise;
    try {
      const csv = multipartUpload("customers.csv", "text/csv", "Customer Name\nJane\n");
      const upload = await app.inject({
        method: "POST",
        url: `/api/v1/businesses/${businessId}/customer-imports/preview`,
        headers: { ...cookie("owner"), "content-type": csv.contentType },
        payload: csv.body,
      });
      const token = upload.json().data.import.token;
      const missingName = await app.inject({
        method: "POST",
        url: `/api/v1/businesses/${businessId}/customer-imports/validate`,
        headers: cookie("owner"),
        payload: { token, mapping: { phone: 0 } },
      });
      expect(missingName.statusCode).toBe(400);

      const unsupported = multipartUpload("customers.txt", "text/plain", "Customer Name\nJane\n");
      const rejected = await app.inject({
        method: "POST",
        url: `/api/v1/businesses/${businessId}/customer-imports/preview`,
        headers: { ...cookie("owner"), "content-type": unsupported.contentType },
        payload: unsupported.body,
      });
      expect(rejected.statusCode).toBe(400);
    } finally {
      await app.close();
    }
  });

  it("re-checks duplicates at confirm time", async () => {
    const { appPromise, repository } = setup({ identities: [] });
    const app = await appPromise;
    try {
      const csv = multipartUpload("customers.csv", "text/csv", "Customer Name,Customer Reference\nJane Wanjiku,C-RACE\n");
      const upload = await app.inject({
        method: "POST",
        url: `/api/v1/businesses/${businessId}/customer-imports/preview`,
        headers: { ...cookie("owner"), "content-type": csv.contentType },
        payload: csv.body,
      });
      const session = upload.json().data.import;
      const validated = await app.inject({
        method: "POST",
        url: `/api/v1/businesses/${businessId}/customer-imports/validate`,
        headers: cookie("owner"),
        payload: { token: session.token, mapping: { name: 0, externalReference: 1 } },
      });
      expect(validated.json().data.validRows).toBe(1);

      repository.identities.push({ name: "Concurrent Customer", phone: null, email: null, externalReference: "C-RACE" } as CustomerImportIdentityRecord);
      const confirmed = await app.inject({
        method: "POST",
        url: `/api/v1/businesses/${businessId}/customer-imports/confirm`,
        headers: cookie("owner"),
        payload: { token: session.token, mapping: { name: 0, externalReference: 1 } },
      });
      expect(confirmed.statusCode).toBe(200);
      expect(confirmed.json().data.result).toMatchObject({ importedRows: 0, duplicateRows: 1, rejectedRows: 0 });
      expect(repository.stored).toHaveLength(0);
    } finally {
      await app.close();
    }
  });
});
