import { randomUUID } from "node:crypto";
import { createDatabase } from "@ujumu/database";
import { describe, expect, it } from "vitest";
import { createPostgresBusinessesRepository } from "../businesses/businesses.repository.js";
import { createPostgresFinancialOperationsRepository } from "../financial-operations/financial-operations.repository.js";
import { createPostgresInvoicesRepository } from "../invoices/invoices.repository.js";
import { createPostgresWorkspaceRepository } from "../workspaces/workspaces.repository.js";
import { createPostgresReportsRepository } from "./reports.repository.js";

const databaseUrl = process.env.DATABASE_URL;
const describeWithDatabase = databaseUrl ? describe : describe.skip;

describeWithDatabase("reports PostgreSQL exports", () => {
  it("exports exact business-scoped balances, masked payment data and audit activity", async () => {
    if (!databaseUrl) throw new Error("DATABASE_URL is required");
    const db = createDatabase({ url: databaseUrl, maxConnections: 4 });
    const suffix = randomUUID();
    const userIds: string[] = [];
    let workspaceId: string | undefined;
    let businessId: string | undefined;
    try {
      for (const role of ["owner", "viewer", "outsider", "admin"]) {
        const [user] = await db.sql`INSERT INTO users (email,password_hash,full_name) VALUES (${role + suffix + "@example.test"},'hash','Report Test') RETURNING id`;
        userIds.push(user!.id);
      }
      const workspace = await createPostgresWorkspaceRepository(db).createForUser({ userId: userIds[0]!, name: `Reports ${suffix}` });
      workspaceId = workspace.id;
      await db.sql`INSERT INTO workspace_memberships (workspace_id,user_id,role) VALUES (${workspace.id},${userIds[1]!},'MEMBER'),(${workspace.id},${userIds[3]!},'ADMIN')`;
      const business = await createPostgresBusinessesRepository(db).createForWorkspace({ userId: userIds[0]!, workspaceId: workspace.id, name: `Report Client ${suffix}` });
      businessId = business!.id;
      await db.sql`INSERT INTO business_memberships (business_id,user_id,role) VALUES (${business!.id},${userIds[1]!},'VIEWER')`;
      const account = await createPostgresBusinessesRepository(db).createPaymentAccount({ businessId: business!.id, userId: userIds[0]!, accountType: "PAYBILL", accountIdentifier: `REPORT-${suffix}`, displayName: "Main Paybill" });
      const [batch] = await db.sql`INSERT INTO import_batches (business_id,payment_account_id,uploaded_by,import_type,original_filename,storage_key,file_hash,file_size_bytes,source_headers,status,total_rows,accepted_rows) VALUES (${business!.id},${account!.id},${userIds[0]!},'MPESA_TRANSACTIONS','statement.csv',${suffix + ".csv"},${suffix.replaceAll("-", "").padEnd(64, "b").slice(0, 64)},100,'[]'::jsonb,'COMPLETED',1,1) RETURNING id`;
      const [row] = await db.sql`INSERT INTO import_rows (business_id,import_batch_id,row_number,raw_data,status,normalized_data) VALUES (${business!.id},${batch!.id},2,'{}'::jsonb,'IMPORTED','{}'::jsonb) RETURNING id`;
      const [transaction] = await db.sql`INSERT INTO transactions (business_id,payment_account_id,import_row_id,receipt_code,transaction_type,direction,amount_minor,currency,payer_name,payer_phone,account_reference,transaction_at,source_fingerprint) VALUES (${business!.id},${account!.id},${row!.id},${"REPORT-" + suffix},'PAYMENT','CREDIT',10000,'KES','=Formula Test','0712345678','INV-REPORT','2026-11-10T08:00:00Z',${suffix}) RETURNING id`;
      const invoice = await createPostgresInvoicesRepository(db).createForBusiness({ businessId: business!.id, userId: userIds[0]!, invoiceNumber: `INV-REPORT-${suffix}`, customerName: "Jane Wanjiku", amountDueMinor: "8000", issueDate: "2026-11-01" });
      await createPostgresFinancialOperationsRepository(db).createManualAllocation({ businessId: business!.id, userId: userIds[0]!, transactionId: transaction!.id, invoiceId: invoice!.id, amountMinor: "5000", idempotencyKey: `report-allocation-${suffix}` });
      await db.sql`INSERT INTO exceptions (business_id,transaction_id,exception_type,status,priority,description) VALUES (${business!.id},${transaction!.id},'OVERPAYMENT','OPEN','HIGH','Unallocated customer excess requires review.')`;
      const [reversalRow] = await db.sql`INSERT INTO import_rows (business_id,import_batch_id,row_number,raw_data,status,normalized_data) VALUES (${business!.id},${batch!.id},3,'{}'::jsonb,'IMPORTED','{}'::jsonb) RETURNING id`;
      await db.sql`INSERT INTO transactions (business_id,payment_account_id,import_row_id,receipt_code,transaction_type,direction,amount_minor,currency,account_reference,transaction_at,reversal_of_transaction_id,source_fingerprint) VALUES (${business!.id},${account!.id},${reversalRow!.id},${"REPORT-REV-"+suffix},'REVERSAL','DEBIT',2000,'KES','INV-REPORT','2026-11-10T09:00:00Z',${transaction!.id},${suffix+"-reversal"})`;
      await db.sql`INSERT INTO audit_events (business_id,actor_user_id,action,entity_type,entity_id,after_data) VALUES (${business!.id},NULL,'EXCEPTION_AUTO_RESOLVED','EXCEPTION',${randomUUID()},'{}'::jsonb)`;

      const repository = createPostgresReportsRepository(db);
      const summary = await repository.exportReport(business!.id, userIds[0]!, "SUMMARY", {});
      expect(summary?.businessName).toBe(`Report Client ${suffix}`);
      const metric = (name: string) => summary?.rows.find((item) => item.metric === name)?.value;
      expect(metric("Gross imported payment volume")).toBe("KES 100.00");
      expect(metric("Linked reversal volume")).toBe("KES 20.00");
      expect(metric("Net payment volume after reversals")).toBe("KES 80.00");
      expect(metric("Effectively allocated volume")).toBe("KES 50.00");
      expect(metric("Unmatched payment volume")).toBe("KES 0.00");
      expect(metric("Overpayment value awaiting review")).toBe("KES 30.00");
      expect(metric("Allocation completion of net payment volume")).toBe("62.50%");
      expect(metric("Outstanding invoice balance")).toBe("KES 30.00");
      expect(metric("Partially paid invoices")).toBe("1");

      const invoices = await repository.exportReport(business!.id, userIds[0]!, "OUTSTANDING_INVOICES", {});
      expect(invoices?.rows).toHaveLength(1);
      expect(invoices?.rows[0]).toMatchObject({ invoiceAmount: "KES 80.00", paidAmount: "KES 50.00", outstandingAmount: "KES 30.00", status: "PARTIALLY_PAID" });

      const payments = await repository.exportReport(business!.id, userIds[0]!, "UNALLOCATED_PAYMENTS", {});
      expect(payments?.rows).toHaveLength(1);
      expect(payments?.rows[0]).toMatchObject({ payerName: "=Formula Test", payerPhoneMasked: "••••5678", paymentAmount: "KES 100.00", allocatedAmount: "KES 50.00", reversedAmount: "KES 20.00", unallocatedAmount: "KES 30.00", latestOutcome: "NOT_RUN", sourceFilename: "statement.csv", sourceRowNumber: "2" });

      const audit = await repository.exportReport(business!.id, userIds[0]!, "AUDIT_ACTIVITY", {});
      expect(audit?.rows.some((item) => item.action === "ALLOCATION_CREATED")).toBe(true);
      expect(audit?.rows.find((item) => item.action === "EXCEPTION_AUTO_RESOLVED")?.actorName).toBe("System");
      const periodSummary = await repository.exportReport(business!.id, userIds[0]!, "SUMMARY", { from: "2026-11-10", to: "2026-11-10" });
      expect(periodSummary?.rows.find((item) => item.metric === "Gross imported payment volume")?.value).toBe("KES 100.00");
      expect(periodSummary?.rows.find((item) => item.metric === "Outstanding invoice balance")?.value).toBe("KES 0.00");

      // Report date filters must use each business' local timezone. 00:30Z on
      // Nov 10 is still Nov 9 in Los Angeles and should appear in the Nov 9 report.
      await db.sql`UPDATE businesses SET timezone = 'America/Los_Angeles' WHERE id = ${business!.id}`;
      const [timezoneRow] = await db.sql`INSERT INTO import_rows (business_id,import_batch_id,row_number,raw_data,status,normalized_data) VALUES (${business!.id},${batch!.id},4,'{}'::jsonb,'IMPORTED','{}'::jsonb) RETURNING id`;
      const [timezoneTransaction] = await db.sql`INSERT INTO transactions (business_id,payment_account_id,import_row_id,receipt_code,transaction_type,direction,amount_minor,currency,payer_name,transaction_at,source_fingerprint) VALUES (${business!.id},${account!.id},${timezoneRow!.id},${"REPORT-TZ-"+suffix},'PAYMENT','CREDIT',1000,'KES','Timezone Test','2026-11-10T00:30:00Z',${suffix+"-timezone"}) RETURNING id`;
      await db.sql`INSERT INTO exceptions (business_id,transaction_id,exception_type,status,priority,description,created_at) VALUES (${business!.id},${timezoneTransaction!.id},'OVERPAYMENT','OPEN','HIGH','Timezone-boundary exception', '2026-11-10T00:30:00Z')`;
      await db.sql`INSERT INTO audit_events (business_id,actor_user_id,action,entity_type,entity_id,after_data,created_at) VALUES (${business!.id},${userIds[0]!},'TIMEZONE_BOUNDARY','TRANSACTION',${timezoneTransaction!.id},'{}'::jsonb,'2026-11-10T00:30:00Z')`;
      const timezoneSummary = await repository.exportReport(business!.id, userIds[0]!, "SUMMARY", { from: "2026-11-09", to: "2026-11-09" });
      expect(timezoneSummary?.rows.find((item) => item.metric === "Gross imported payment volume")?.value).toBe("KES 10.00");
      expect(timezoneSummary?.rows.find((item) => item.metric === "Open exceptions")?.value).toBe("1");
      const timezonePayments = await repository.exportReport(business!.id, userIds[0]!, "UNALLOCATED_PAYMENTS", { from: "2026-11-09", to: "2026-11-09" });
      expect(timezonePayments?.rows).toHaveLength(1);
      expect(timezonePayments?.rows[0]?.receiptCode).toBe("REPORT-TZ-"+suffix);
      const timezoneAudit = await repository.exportReport(business!.id, userIds[0]!, "AUDIT_ACTIVITY", { from: "2026-11-09", to: "2026-11-09" });
      expect(timezoneAudit?.rows.some((item) => item.action === "TIMEZONE_BOUNDARY")).toBe(true);
      await expect(repository.exportReport(business!.id, userIds[1]!, "SUMMARY", {})).resolves.toBeTruthy();
      await expect(repository.exportReport(business!.id, userIds[3]!, "SUMMARY", {})).resolves.toBeTruthy();
      await expect(repository.exportReport(business!.id, userIds[2]!, "SUMMARY", {})).resolves.toBeNull();
    } finally {
      if (businessId) {
        await db.sql`DELETE FROM exceptions WHERE business_id=${businessId}`;
        await db.sql`DELETE FROM allocation_reversals WHERE business_id=${businessId}`;
        await db.sql`DELETE FROM allocations WHERE business_id=${businessId}`;
        await db.sql`DELETE FROM audit_events WHERE business_id=${businessId}`;
        await db.sql`DELETE FROM transactions WHERE business_id=${businessId}`;
        await db.sql`DELETE FROM invoices WHERE business_id=${businessId}`;
        await db.sql`DELETE FROM import_rows WHERE business_id=${businessId}`;
        await db.sql`DELETE FROM import_batches WHERE business_id=${businessId}`;
        await db.sql`DELETE FROM payment_accounts WHERE business_id=${businessId}`;
        await db.sql`DELETE FROM businesses WHERE id=${businessId}`;
      }
      if (workspaceId) await db.sql`DELETE FROM workspaces WHERE id=${workspaceId}`;
      for (const id of userIds) await db.sql`DELETE FROM users WHERE id=${id}`;
      await db.close();
    }
  });
});
