import { randomUUID } from "node:crypto";
import { createDatabase } from "@ujumu/database";
import { describe, expect, it } from "vitest";
import { createPostgresBusinessesRepository } from "../businesses/businesses.repository.js";
import { createPostgresWorkspaceRepository } from "../workspaces/workspaces.repository.js";
import { createPostgresCustomersRepository } from "./customers.repository.js";
import { createPostgresInvoicesRepository } from "./invoices.repository.js";
import { createPostgresRecurringInvoicesRepository } from "./recurring-invoices.repository.js";

const databaseUrl = process.env.DATABASE_URL;
const describeWithDatabase = databaseUrl ? describe : describe.skip;

describeWithDatabase("recurring invoices PostgreSQL integration", () => {
  it("creates tenant-scoped templates, generates idempotent calendar-safe drafts and issues them only on request", async () => {
    if (!databaseUrl) throw new Error("DATABASE_URL is required.");
    const database = createDatabase({ url: databaseUrl, maxConnections: 5 });
    const suffix = randomUUID();
    const userIds: string[] = [];
    const businessIds: string[] = [];
    let workspaceId: string | undefined;
    const templateIds: string[] = [];
    try {
      for (const role of ["owner", "viewer", "outsider", "admin"]) {
        const [user] = await database.sql.unsafe<{id:string}[]>(
          "INSERT INTO users (email,password_hash,full_name) VALUES ($1,'test-hash','Recurring Invoice Test') RETURNING id",
          [role + "-" + suffix + "@example.test"]
        );
        userIds.push(user!.id);
      }
      const workspace = await createPostgresWorkspaceRepository(database).createForUser({
        userId: userIds[0]!, name: "Recurring Invoice Workspace " + suffix,
      });
      workspaceId = workspace.id;
      await database.sql.unsafe(
        "INSERT INTO workspace_memberships (workspace_id,user_id,role) VALUES ($1,$2,'MEMBER'),($1,$3,'ADMIN')",
        [workspace.id,userIds[1]!,userIds[3]!]
      );
      const businesses = createPostgresBusinessesRepository(database);
      for (const name of ["Recurring Invoice Client","Other Client"]) {
        const business = await businesses.createForWorkspace({
          userId: userIds[0]!, workspaceId: workspace.id, name: name + " " + suffix,
        });
        businessIds.push(business!.id);
      }
      await database.sql.unsafe(
        "INSERT INTO business_memberships (business_id,user_id,role) VALUES ($1,$2,'VIEWER')",
        [businessIds[0]!,userIds[1]!]
      );
      const customer = await createPostgresCustomersRepository(database).createForBusiness({
        businessId: businessIds[0]!, userId: userIds[0]!, name: "Monthly Retainer Customer",
      });

      const repository = createPostgresRecurringInvoicesRepository(database);
      const invoices = createPostgresInvoicesRepository(database);
      const template = await repository.createTemplate({
        businessId: businessIds[0]!, userId: userIds[0]!, customerId: customer!.id,
        description: "Monthly bookkeeping retainer", amountMinor: "125000",
        cadence: "MONTHLY", nextOccurrenceDate: "2027-01-31", dueDays: 15,
        invoiceNumberPrefix: "BOOK", paymentReference: "MONTHLY-BOOK",
      });
      expect(template).toMatchObject({
        customerName: "Monthly Retainer Customer", nextOccurrenceDate: "2027-01-31",
        anchorDay: 31, isActive: true,
      });
      templateIds.push(template!.id);

      await expect(repository.listForBusiness(businessIds[0]!, userIds[2]!)).resolves.toBeNull();
      await expect(repository.listForBusiness(businessIds[0]!, userIds[1]!)).resolves.toHaveLength(1);
      await expect(repository.createTemplate({
        businessId: businessIds[0]!, userId: userIds[1]!, customerId: customer!.id,
        description: "Viewer cannot create", amountMinor: "1000", cadence: "MONTHLY",
        nextOccurrenceDate: "2027-01-31", dueDays: 0, invoiceNumberPrefix: "VIEW",
      })).resolves.toBeNull();

      const january = await repository.generateDraft({
        businessId: businessIds[0]!, templateId: template!.id, userId: userIds[0]!,
        occurrenceDate: "2027-01-31", asOfDate: "2027-01-31",
      });
      expect(january).toMatchObject({
        generated: true, occurrenceDate: "2027-01-31", nextOccurrenceDate: "2027-02-28",
        invoice: { status: "DRAFT", occurrenceDate: "2027-01-31" },
      });
      const draftId = january!.invoice!.id;
      const [draftRow] = await database.sql.unsafe<{issueDate:string;dueDate:string;amountMinor:string;paymentReference:string;status:string}[]>(
        "SELECT issue_date::text AS \"issueDate\",due_date::text AS \"dueDate\",amount_due_minor::text AS \"amountMinor\",payment_reference AS \"paymentReference\",status FROM invoices WHERE business_id=$1 AND id=$2",
        [businessIds[0]!,draftId]
      );
      expect(draftRow).toMatchObject({
        issueDate: "2027-01-31", dueDate: "2027-02-15", amountMinor: "125000", status: "DRAFT",
      });
      expect(draftRow!.paymentReference).toMatch(/^MONTHLY-BOOK-[A-F0-9]{8}-20270131$/);

      const retry = await repository.generateDraft({
        businessId: businessIds[0]!, templateId: template!.id, userId: userIds[0]!,
        occurrenceDate: "2027-01-31", asOfDate: "2027-01-31",
      });
      expect(retry).toMatchObject({ generated: false, invoice: { id: draftId, status: "DRAFT" } });
      const [duplicateCount] = await database.sql.unsafe<{count:number}[]>(
        "SELECT count(*)::int AS count FROM invoices WHERE business_id=$1 AND recurring_template_id=$2 AND occurrence_date='2027-01-31'::date",
        [businessIds[0]!,template!.id]
      );
      expect(duplicateCount?.count).toBe(1);

      await expect(invoices.listForBusiness(businessIds[0]!, userIds[0]!, { status: "DRAFT" }))
        .resolves.toMatchObject([expect.objectContaining({ id: draftId, status: "DRAFT" })]);
      const updated = await repository.updateTemplate({
        businessId: businessIds[0]!, templateId: template!.id, userId: userIds[0]!,
        changes: { amountMinor: "150000" },
      });
      expect(updated?.amountMinor).toBe("150000");
      const february = await repository.generateDraft({
        businessId: businessIds[0]!, templateId: template!.id, userId: userIds[0]!,
        occurrenceDate: "2027-02-28", asOfDate: "2027-02-28",
      });
      expect(february).toMatchObject({
        generated: true, nextOccurrenceDate: "2027-03-31",
        invoice: { status: "DRAFT", occurrenceDate: "2027-02-28" },
      });
      const [snapshot] = await database.sql.unsafe<{amountMinor:string}[]>(
        "SELECT amount_due_minor::text AS \"amountMinor\" FROM invoices WHERE id=$1",
        [draftId]
      );
      expect(snapshot?.amountMinor).toBe("125000");

      await expect(repository.issueDraft({
        businessId: businessIds[0]!, invoiceId: draftId, userId: userIds[0]!,
      })).resolves.toMatchObject({ id: draftId, status: "OPEN" });
      await expect(invoices.findForBusiness(businessIds[0]!, draftId, userIds[0]!))
        .resolves.toMatchObject({ status: "OPEN" });
      await expect(repository.issueDraft({
        businessId: businessIds[0]!, invoiceId: draftId, userId: userIds[0]!,
      })).resolves.toBeNull();

      const annual = await repository.createTemplate({
        businessId: businessIds[0]!, userId: userIds[0]!, customerId: customer!.id,
        description: "Annual renewal", amountMinor: "50000", cadence: "ANNUAL",
        nextOccurrenceDate: "2024-02-29", dueDays: 0, invoiceNumberPrefix: "YEAR",
      });
      templateIds.push(annual!.id);
      const leap = await repository.generateDraft({
        businessId: businessIds[0]!, templateId: annual!.id, userId: userIds[0]!,
        occurrenceDate: "2024-02-29", asOfDate: "2024-02-29",
      });
      expect(leap).toMatchObject({ generated: true, nextOccurrenceDate: "2025-02-28" });

      const [auditCount] = await database.sql.unsafe<{count:number}[]>(
        "SELECT count(*)::int AS count FROM audit_events WHERE business_id=$1 AND entity_type IN ('INVOICE','RECURRING_INVOICE_TEMPLATE') AND action IN ('RECURRING_INVOICE_TEMPLATE_CREATED','RECURRING_INVOICE_DRAFT_GENERATED','RECURRING_INVOICE_OCCURRENCE_ADVANCED','RECURRING_INVOICE_DRAFT_ISSUED','RECURRING_INVOICE_TEMPLATE_UPDATED')",
        [businessIds[0]!]
      );
      expect(auditCount?.count).toBeGreaterThanOrEqual(8);
    } finally {
      for (const businessId of businessIds) {
        await database.sql.unsafe("DELETE FROM audit_events WHERE business_id=$1",[businessId]);
        await database.sql.unsafe("DELETE FROM invoices WHERE business_id=$1",[businessId]);
        await database.sql.unsafe("DELETE FROM recurring_invoice_templates WHERE business_id=$1",[businessId]);
        await database.sql.unsafe("DELETE FROM customers WHERE business_id=$1",[businessId]);
        await database.sql.unsafe("DELETE FROM businesses WHERE id=$1",[businessId]);
      }
      if (workspaceId) await database.sql.unsafe("DELETE FROM workspaces WHERE id=$1",[workspaceId]);
      for (const userId of userIds) await database.sql.unsafe("DELETE FROM users WHERE id=$1",[userId]);
      await database.close();
    }
  });
});
