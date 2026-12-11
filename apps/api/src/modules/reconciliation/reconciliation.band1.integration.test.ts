import { randomUUID } from "node:crypto";
import { createDatabase } from "@ujumu/database";
import { ConflictError } from "@ujumu/shared";
import { describe, expect, it } from "vitest";
import { createPostgresBusinessesRepository } from "../businesses/businesses.repository.js";
import { createPostgresBulkExceptionsRepository } from "../exceptions/exceptions.bulk.js";
import { createPostgresCustomersRepository } from "../invoices/customers.repository.js";
import { createPostgresInvoicesRepository } from "../invoices/invoices.repository.js";
import { createPostgresFinancialOperationsRepository } from "../financial-operations/financial-operations.repository.js";
import { createPostgresWorkspaceRepository } from "../workspaces/workspaces.repository.js";
import { createPostgresReconciliationRepository } from "./reconciliation.repository.js";
import { createReconciliationService } from "./reconciliation.service.js";
import { createPostgresReconciliationSettingsRepository } from "./reconciliation.settings.repository.js";
import { createPostgresReconciliationSchedulesRepository } from "./reconciliation.schedules.js";
import { executeScheduleRun } from "./reconciliation.schedule-runner.js";
import { createReconciliationScheduleWorker } from "./reconciliation.schedule-worker.js";
import { createPostgresPracticeReportsRepository } from "../reports/reports.practice.js";
import { createPostgresReportBrandingRepository } from "../reports/reports.branding.js";
import { createPostgresReportsRepository } from "../reports/reports.repository.js";
import { renderReportExport } from "../reports/reports.export.js";

const databaseUrl = process.env.DATABASE_URL;
const describeWithDatabase = databaseUrl ? describe : describe.skip;

describeWithDatabase("Band 1 PostgreSQL behaviour", () => {
  it("covers settings snapshots, aliases, schedules, bulk actions, practice scope and branding", async () => {
    if (!databaseUrl) throw new Error("DATABASE_URL is required");
    const db = createDatabase({ url: databaseUrl, maxConnections: 4 });
    const suffix = randomUUID();
    const userIds: string[] = [];
    let workspaceId: string | undefined;
    let businessId: string | undefined;
    let business2Id: string | undefined;
    const cleanupBusinesses: string[] = [];
    try {
      for (const role of ["owner", "viewer", "outsider"]) {
        const [user] = await db.sql`INSERT INTO users (email,password_hash,full_name) VALUES (${role + suffix + "@example.test"},'hash','Band1 Test') RETURNING id`;
        userIds.push(user!.id);
      }
      const [owner, viewer, outsider] = userIds as [string, string, string];
      const workspace = await createPostgresWorkspaceRepository(db).createForUser({ userId: owner, name: `Band1 ${suffix}` });
      workspaceId = workspace.id;
      const businessesRepo = createPostgresBusinessesRepository(db);
      const business = await businessesRepo.createForWorkspace({ userId: owner, workspaceId: workspace.id, name: `Band1 Client ${suffix}` });
      businessId = business!.id; cleanupBusinesses.push(business!.id);
      const business2 = await businessesRepo.createForWorkspace({ userId: owner, workspaceId: workspace.id, name: `Band1 Client2 ${suffix}` });
      business2Id = business2!.id; cleanupBusinesses.push(business2!.id);
      await db.sql`INSERT INTO business_memberships (business_id,user_id,role) VALUES (${business!.id},${viewer},'VIEWER')`;
      const account = await businessesRepo.createPaymentAccount({ businessId: business!.id, userId: owner, accountType: "PAYBILL", accountIdentifier: `BAND1-${suffix}`, displayName: "Main" });

      const [batch] = await db.sql`INSERT INTO import_batches (business_id,payment_account_id,uploaded_by,import_type,original_filename,storage_key,file_hash,file_size_bytes,source_headers,status,total_rows,accepted_rows) VALUES (${business!.id},${account!.id},${owner},'MPESA_TRANSACTIONS','statement.csv',${suffix + ".csv"},${suffix.replaceAll("-", "").padEnd(64, "c").slice(0, 64)},100,'[]'::jsonb,'COMPLETED',1,1) RETURNING id`;
      const [row] = await db.sql`INSERT INTO import_rows (business_id,import_batch_id,row_number,raw_data,status,normalized_data) VALUES (${business!.id},${batch!.id},2,'{}'::jsonb,'IMPORTED','{}'::jsonb) RETURNING id`;
      const [transaction] = await db.sql`INSERT INTO transactions (business_id,payment_account_id,import_row_id,receipt_code,transaction_type,direction,amount_minor,currency,payer_name,payer_phone,account_reference,transaction_at,source_fingerprint) VALUES (${business!.id},${account!.id},${row!.id},${"BAND1-" + suffix},'PAYMENT','CREDIT',10000,'KES','Jane Wanjiku','0712345678','INV-BAND1','2026-11-10T08:00:00Z',${suffix}) RETURNING id`;

      const customersRepo = createPostgresCustomersRepository(db);
      const customer = await customersRepo.createForBusiness({ businessId: business!.id, userId: owner, name: "Jane Wanjiku", phone: "0712345678" });
      expect(customer).toBeTruthy();
      const invoice = await createPostgresInvoicesRepository(db).createForBusiness({
        businessId: business!.id, userId: owner, invoiceNumber: "INV-BAND1", customerId: customer!.id,
        customerName: "Jane Wanjiku", amountDueMinor: "10000", issueDate: "2026-11-01",
      });
      await db.sql`UPDATE invoices SET payment_reference = 'INV-BAND1' WHERE id = ${invoice!.id}`;

      // --- Settings: defaults, update, permissions ---
      const settingsRepo = createPostgresReconciliationSettingsRepository(db);
      const defaults = await settingsRepo.get(business!.id, owner);
      expect(defaults).toMatchObject({ isDefault: true, minimumProbabilisticScore: 0.65, aliasEvidenceEnabled: true });
      const updated = await settingsRepo.update({
        businessId: business!.id, userId: owner, aliasEvidenceEnabled: false, referenceNormalisationEnabled: true,
        historicalPayerEvidenceEnabled: true, groupedSettlementsEnabled: true, probabilisticAssignmentEnabled: true, minimumProbabilisticScore: 0.8,
      });
      expect(updated).toMatchObject({ isDefault: false, minimumProbabilisticScore: 0.8, aliasEvidenceEnabled: false });
      await expect(settingsRepo.get(business!.id, outsider)).resolves.toBeNull();
      await expect(settingsRepo.update({
        businessId: business!.id, userId: viewer, aliasEvidenceEnabled: true, referenceNormalisationEnabled: false,
        historicalPayerEvidenceEnabled: true, groupedSettlementsEnabled: true, probabilisticAssignmentEnabled: true, minimumProbabilisticScore: 0.65,
      })).resolves.toBeNull();

      // --- Run snapshots the settings ---
      const reconciliationService = createReconciliationService(createPostgresReconciliationRepository(db));
      const run = await reconciliationService.createRun({ businessId: business!.id, userId: owner, idempotencyKey: `band1-run-${suffix}` });
      expect(run?.run.settingsSnapshot).toMatchObject({ minimumProbabilisticScore: 0.8, aliasEvidenceEnabled: false });
      expect(run?.proposals.some((proposal) => proposal.matchRule === "EXACT_REFERENCE")).toBe(true);

      // --- Aliases ---
      const alias = await customersRepo.addAlias({ businessId: business!.id, customerId: customer!.id, userId: owner, alias: "J Wanjiku Traders" });
      expect(alias?.normalizedAlias).toBe("J WANJIKU TRADERS");
      await expect(customersRepo.addAlias({ businessId: business!.id, customerId: customer!.id, userId: owner, alias: "j   wanjiku traders" })).rejects.toBeInstanceOf(ConflictError);
      const found = await customersRepo.listForBusiness(business!.id, owner, "Wanjiku Traders");
      expect(found?.map((item) => item.id)).toContain(customer!.id);
      expect(found?.[0]?.aliases).toContain("J Wanjiku Traders");
      await expect(customersRepo.addAlias({ businessId: business!.id, customerId: customer!.id, userId: outsider, alias: "Other" })).resolves.toBeNull();
      const [aliasAudit] = await db.sql`SELECT COUNT(*)::int AS count FROM audit_events WHERE business_id = ${business!.id} AND action = 'CUSTOMER_ALIAS_ADDED'`;
      expect(Number(aliasAudit!.count)).toBe(1);

      // --- Bulk proposal acceptance: exact eligible, weak rejected, replay safe ---
      const financialRepo = createPostgresFinancialOperationsRepository(db);
      const exactProposal = run!.proposals.find((proposal) => proposal.matchRule === "EXACT_REFERENCE")!;
      const [weakRowImport] = await db.sql`INSERT INTO import_rows (business_id,import_batch_id,row_number,raw_data,status,normalized_data) VALUES (${business!.id},${batch!.id},3,'{}'::jsonb,'IMPORTED','{}'::jsonb) RETURNING id`;
      const [weakRow] = await db.sql`INSERT INTO transactions (business_id,payment_account_id,import_row_id,receipt_code,transaction_type,direction,amount_minor,currency,payer_name,payer_phone,account_reference,transaction_at,source_fingerprint) VALUES (${business!.id},${account!.id},${weakRowImport!.id},${"BAND1W-" + suffix},'PAYMENT','CREDIT',5000,'KES','Jane Wanjiku','0712345678',NULL,'2026-11-11T08:00:00Z',${suffix + "-weak"}) RETURNING id`;
      await db.sql`INSERT INTO match_proposals (business_id,reconciliation_run_id,transaction_id,invoice_id,proposed_amount_minor,match_rule,confidence,explanation,status) VALUES (${business!.id},${run!.run.id},${weakRow!.id},${invoice!.id},5000,'COMBINED_EVIDENCE','MEDIUM','{"rule":"COMBINED_EVIDENCE","reasons":[],"evidence":{"overpayment":false}}'::jsonb,'SUGGESTED') RETURNING id`;
      const [weakProposal] = await db.sql`SELECT id FROM match_proposals WHERE business_id = ${business!.id} AND reconciliation_run_id = ${run!.run.id} AND match_rule = 'COMBINED_EVIDENCE' ORDER BY created_at DESC LIMIT 1`;
      const bulkAcceptKey = `band1-bulk-accept-${suffix}`;
      const bulkAccept = await financialRepo.acceptProposalsBulk({ businessId: business!.id, userId: owner, runId: run!.run.id, proposalIds: [exactProposal.id, weakProposal!.id], idempotencyKey: bulkAcceptKey });
      expect(bulkAccept?.succeeded).toBe(1);
      expect(bulkAccept?.outcomes.find((item) => item.proposalId === weakProposal!.id)?.status).toBe("FAILED");
      const replay = await financialRepo.acceptProposalsBulk({ businessId: business!.id, userId: owner, runId: run!.run.id, proposalIds: [exactProposal.id, weakProposal!.id], idempotencyKey: bulkAcceptKey });
      expect(replay?.replayed).toBe(true);
      const [allocationCount] = await db.sql`SELECT COUNT(*)::int AS count FROM allocations WHERE business_id = ${business!.id} AND match_proposal_id = ${exactProposal.id}`;
      expect(Number(allocationCount!.count)).toBe(1);

      // --- Bulk exceptions with per-record outcomes and replay ---
      const [e1] = await db.sql`INSERT INTO exceptions (business_id,transaction_id,exception_type,status,priority,description) VALUES (${business!.id},${transaction!.id},'UNMATCHED_PAYMENT','OPEN','MEDIUM','Needs review') RETURNING id`;
      const [e2] = await db.sql`INSERT INTO exceptions (business_id,invoice_id,exception_type,status,priority,description) VALUES (${business!.id},${invoice!.id},'UNPAID_INVOICE','OPEN','LOW','Unpaid') RETURNING id`;
      const [e3] = await db.sql`INSERT INTO exceptions (business_id,invoice_id,exception_type,status,priority,description,resolution_note,resolved_by,resolved_at) VALUES (${business!.id},${invoice!.id},'PARTIAL_PAYMENT','RESOLVED','LOW','Partial', 'Already handled', ${owner}, now()) RETURNING id`;
      const bulkExceptions = createPostgresBulkExceptionsRepository(db);
      const bulkKey = `band1-bulk-exc-${suffix}`;
      const bulkResult = await bulkExceptions.execute({ businessId: business!.id, userId: owner, idempotencyKey: bulkKey, action: "ASSIGN", exceptionIds: [e1!.id, e2!.id, e3!.id], assignedTo: owner });
      expect(bulkResult?.succeeded).toBe(2);
      expect(bulkResult?.outcomes.find((item) => item.exceptionId === e3!.id)?.status).toBe("SKIPPED");
      const [assignedBefore] = await db.sql`SELECT COUNT(*)::int AS count FROM audit_events WHERE business_id = ${business!.id} AND action = 'EXCEPTION_ASSIGNED'`;
      const bulkReplay = await bulkExceptions.execute({ businessId: business!.id, userId: owner, idempotencyKey: bulkKey, action: "ASSIGN", exceptionIds: [e1!.id, e2!.id, e3!.id], assignedTo: owner });
      expect(bulkReplay?.replayed).toBe(true);
      const [assignedAfter] = await db.sql`SELECT COUNT(*)::int AS count FROM audit_events WHERE business_id = ${business!.id} AND action = 'EXCEPTION_ASSIGNED'`;
      expect(Number(assignedAfter!.count)).toBe(Number(assignedBefore!.count));
      await expect(bulkExceptions.execute({ businessId: business!.id, userId: owner, idempotencyKey: bulkKey, action: "RESOLVE", exceptionIds: [e1!.id], note: "Different request" })).rejects.toBeInstanceOf(ConflictError);

      // Bulk assignment to a VIEWER business member must reject without mutation.
      const [e4] = await db.sql`INSERT INTO exceptions (business_id,transaction_id,exception_type,status,priority,description) VALUES (${business!.id},${transaction!.id},'DATA_ISSUE','OPEN','LOW','Viewer assignment target') RETURNING id`;
      const [assignedBeforeViewer] = await db.sql`SELECT COUNT(*)::int AS count FROM audit_events WHERE business_id = ${business!.id} AND action = 'EXCEPTION_ASSIGNED'`;
      await expect(bulkExceptions.execute({
        businessId: business!.id, userId: owner, idempotencyKey: `band1-bulk-viewer-${suffix}`,
        action: "ASSIGN", exceptionIds: [e4!.id], assignedTo: viewer,
      })).rejects.toBeInstanceOf(ConflictError);
      const [e4After] = await db.sql`SELECT status, assigned_to AS "assignedTo" FROM exceptions WHERE id = ${e4!.id}`;
      expect(e4After).toMatchObject({ status: "OPEN", assignedTo: null });
      const [assignedAfterViewer] = await db.sql`SELECT COUNT(*)::int AS count FROM audit_events WHERE business_id = ${business!.id} AND action = 'EXCEPTION_ASSIGNED'`;
      expect(Number(assignedAfterViewer!.count)).toBe(Number(assignedBeforeViewer!.count));

      // --- Schedules: create, manual run, due claim, archive ---
      const schedulesRepo = createPostgresReconciliationSchedulesRepository(db);
      const schedule = await schedulesRepo.create({ businessId: business!.id, userId: owner, name: "Monday reconciliation", cadence: "WEEKLY", timeOfDay: "07:00", dayOfWeek: 1, dayOfMonth: null });
      expect(schedule).toBeTruthy();
      const next = new Date(schedule!.nextRunAt);
      expect(next.getTime()).toBeGreaterThan(Date.now() - 60_000);
      const manualRun = await schedulesRepo.createManualRun({ businessId: business!.id, scheduleId: schedule!.id, userId: owner });
      expect(manualRun?.status).toBe("RUNNING");
      const outcome = await executeScheduleRun(
        { reconciliationService, schedulesRepository: schedulesRepo },
        { runId: manualRun!.id, scheduleId: schedule!.id, scheduledFor: manualRun!.scheduledFor, businessId: business!.id, actorUserId: owner }
      );
      expect(outcome.status).toBe("COMPLETED");
      const runs = await schedulesRepo.listRuns(business!.id, schedule!.id, owner);
      expect(runs?.[0]).toMatchObject({ status: "COMPLETED", trigger: "MANUAL" });
      const staleRun = await schedulesRepo.createManualRun({
        businessId: business!.id,
        scheduleId: schedule!.id,
        userId: owner,
      });
      expect(staleRun?.status).toBe("RUNNING");
      await db.sql`
        UPDATE reconciliation_schedule_runs
        SET started_at = now() - interval '45 minutes'
        WHERE id = ${staleRun!.id}
      `;
      await db.sql`UPDATE reconciliation_schedules SET next_run_at = now() - interval '1 minute' WHERE id = ${schedule!.id}`;

      const scheduleWorker = createReconciliationScheduleWorker(schedulesRepo, reconciliationService, {
        batchSize: 5,
        staleRunMinutes: 30,
      });
      const workerBatch = await scheduleWorker.runBatch();
      expect(workerBatch).toMatchObject({ recovered: 1, claimed: 1, completed: 1, failed: 0 });
      const afterWorkerRuns = await schedulesRepo.listRuns(business!.id, schedule!.id, owner);
      expect(afterWorkerRuns?.some((item) => item.id === staleRun!.id && item.status === "FAILED")).toBe(true);
      expect(afterWorkerRuns?.some((item) => item.trigger === "SCHEDULED" && item.status === "COMPLETED")).toBe(true);

      const secondBatch = await scheduleWorker.runBatch();
      expect(secondBatch).toMatchObject({ claimed: 0, completed: 0, failed: 0 });
      expect(await schedulesRepo.archive({ businessId: business!.id, scheduleId: schedule!.id, userId: owner })).toBe(true);
      expect(await schedulesRepo.list(business!.id, owner)).toEqual([]);

      // --- Practice scope ---
      const practice = createPostgresPracticeReportsRepository(db);
      const analytics = await practice.analytics(workspace.id, owner, {});
      expect(analytics?.businesses.map((row) => row.businessId)).toContain(business!.id);
      expect(BigInt(analytics!.totals.paymentVolumeMinor)).toBeGreaterThan(0n);
      expect(await practice.analytics(workspace.id, outsider, {})).toBeNull();
      const activity = await practice.activity(workspace.id, owner, { limit: 50 });
      expect(activity?.events.some((event) => event.action === "RECONCILIATION_SETTINGS_UPDATED")).toBe(true);
      const firstActivityPage = await practice.activity(workspace.id, owner, { limit: 1 });
      expect(firstActivityPage?.events).toHaveLength(1);
      expect(firstActivityPage?.hasMore).toBe(true);
      expect(firstActivityPage?.nextCursor).toBeTruthy();
      const secondActivityPage = await practice.activity(workspace.id, owner, { limit: 1, cursor: firstActivityPage!.nextCursor! });
      expect(secondActivityPage?.events).toHaveLength(1);
      expect(secondActivityPage?.events[0]?.id).not.toBe(firstActivityPage?.events[0]?.id);
      expect(new Date(secondActivityPage!.events[0]!.createdAt).getTime()).toBeLessThanOrEqual(new Date(firstActivityPage!.events[0]!.createdAt).getTime());
      expect(activity?.events.some((event) => event.action === "CUSTOMER_ALIAS_ADDED")).toBe(true);
      const scoped = await practice.activity(workspace.id, owner, { businessId: business2!.id, limit: 50 });
      expect(scoped?.events.every((event) => event.businessId === business2!.id)).toBe(true);
      const byActor = await practice.activity(workspace.id, owner, { actorUserId: owner, limit: 50 });
      expect(byActor!.events.length).toBeGreaterThan(0);
      expect(byActor!.events.every((event) => event.actorUserId === owner)).toBe(true);
      expect(byActor!.actors.map((actor) => actor.userId)).toContain(owner);
      const byInactiveActor = await practice.activity(workspace.id, owner, { actorUserId: viewer, limit: 50 });
      expect(byInactiveActor!.events).toEqual([]);
      expect(await practice.activity(workspace.id, outsider, { limit: 10 })).toBeNull();

      // --- Branding applies to PDF rendering and stays workspace-scoped ---
      const brandingRepo = createPostgresReportBrandingRepository(db);
      const branding = await brandingRepo.update({ workspaceId: workspace.id, userId: owner, practiceName: "North Star Accountants", accentColor: "#0B4F6C", footerNote: "Prepared for client review" });
      expect(branding?.practiceName).toBe("North Star Accountants");
      expect(await brandingRepo.get(workspace.id, outsider)).toBeNull();
      const dataset = await createPostgresReportsRepository(db).exportReport(business!.id, owner, "SUMMARY", {});
      expect(dataset?.branding).toMatchObject({ practiceName: "North Star Accountants", accentColor: "#0B4F6C" });
      const pdf = (await renderReportExport(dataset!, "pdf")).buffer.toString("ascii");
      expect(pdf).toContain("NORTH STAR ACCOUNTANTS");
      expect(pdf).toContain("Prepared for client review");
    } finally {
      for (const id of cleanupBusinesses) {
        await db.sql`DELETE FROM audit_events WHERE business_id=${id}`;
        await db.sql`DELETE FROM exceptions WHERE business_id=${id}`;
        await db.sql`DELETE FROM allocation_reversals WHERE business_id=${id}`;
        await db.sql`DELETE FROM allocations WHERE business_id=${id}`;
        await db.sql`DELETE FROM match_proposals WHERE business_id=${id}`;
        await db.sql`DELETE FROM reconciliation_results WHERE business_id=${id}`;
        await db.sql`DELETE FROM reconciliation_schedule_runs WHERE business_id=${id}`;
        await db.sql`DELETE FROM reconciliation_schedules WHERE business_id=${id}`;
        await db.sql`DELETE FROM reconciliation_runs WHERE business_id=${id}`;
        await db.sql`DELETE FROM customer_aliases WHERE business_id=${id}`;
        await db.sql`DELETE FROM invoices WHERE business_id=${id}`;
        await db.sql`DELETE FROM transactions WHERE business_id=${id}`;
        await db.sql`DELETE FROM customers WHERE business_id=${id}`;
        await db.sql`DELETE FROM import_rows WHERE business_id=${id}`;
        await db.sql`DELETE FROM import_batches WHERE business_id=${id}`;
        await db.sql`DELETE FROM payment_accounts WHERE business_id=${id}`;
        await db.sql`DELETE FROM business_reconciliation_settings WHERE business_id=${id}`;
        await db.sql`DELETE FROM businesses WHERE id=${id}`;
      }
      if (workspaceId) await db.sql`DELETE FROM workspaces WHERE id=${workspaceId}`;
      for (const id of userIds) await db.sql`DELETE FROM users WHERE id=${id}`;
      await db.close();
    }
  });
});
