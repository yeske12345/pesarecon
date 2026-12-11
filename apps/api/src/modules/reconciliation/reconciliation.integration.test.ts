import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createDatabase } from "@ujumu/database";
import { ConflictError } from "@ujumu/shared";
import { createPostgresBusinessesRepository } from "../businesses/businesses.repository.js";
import { createPostgresWorkspaceRepository } from "../workspaces/workspaces.repository.js";
import { createPostgresInvoicesRepository } from "../invoices/invoices.repository.js";
import { createPostgresExceptionsRepository } from "../exceptions/exceptions.repository.js";
import { reconcileTransactions } from "@ujumu/reconciliation";
import { createPostgresReconciliationRepository } from "./reconciliation.repository.js";
import { createWebhookPublisher } from "../api-access/webhook-delivery.js";
import { encryptWebhookSecret } from "../api-access/webhook-security.js";

const databaseUrl = process.env.DATABASE_URL;
const describeWithDatabase = databaseUrl ? describe : describe.skip;

describeWithDatabase("reconciliation PostgreSQL integration", () => {
  it("loads only eligible business records, persists explainable runs, and replays idempotently", async () => {
    if (!databaseUrl) throw new Error("DATABASE_URL is required");
    const database = createDatabase({ url: databaseUrl, maxConnections: 4 });
    const suffix = randomUUID();
    const userIds: string[] = [];
    const businessIds: string[] = [];
    let workspaceId: string | undefined;
    try {
      for (const role of ["owner", "viewer", "outsider"]) {
        const [user] = await database.sql<{ id: string }[]>`INSERT INTO users (email, password_hash, full_name) VALUES (${`${role}-${suffix}@example.test`}, 'test-hash', 'Reconciliation Integration') RETURNING id`;
        userIds.push(user!.id);
      }
      const workspace = await createPostgresWorkspaceRepository(database).createForUser({ userId: userIds[0]!, name: `Reconciliation Workspace ${suffix}` });
      workspaceId = workspace.id;
      await database.sql`INSERT INTO workspace_memberships (workspace_id, user_id, role) VALUES (${workspace.id}, ${userIds[1]!}, 'MEMBER')`;
      const businesses = createPostgresBusinessesRepository(database);
      const business = await businesses.createForWorkspace({ userId: userIds[0]!, workspaceId: workspace.id, name: `Reconciliation Client ${suffix}` });
      const otherBusiness = await businesses.createForWorkspace({ userId: userIds[0]!, workspaceId: workspace.id, name: `Other Reconciliation Client ${suffix}` });
      businessIds.push(business!.id, otherBusiness!.id);
      const webhookEncryptionKey = "ab".repeat(32);
      await database.sql`
        INSERT INTO webhook_endpoints (business_id,url,description,secret_encrypted,events,created_by)
        VALUES (
          ${business!.id},
          'https://hooks.example.test/reconciliation',
          'Reconciliation integration test',
          ${encryptWebhookSecret("reconciliation-test-secret", webhookEncryptionKey)},
          ${["reconciliation.completed", "exception.assigned"]}::text[],
          ${userIds[0]!}
        )
      `;
      const webhookPublisher = createWebhookPublisher(database);
      await database.sql`INSERT INTO business_memberships (business_id, user_id, role) VALUES (${business!.id}, ${userIds[1]!}, 'VIEWER')`;
      const account = await businesses.createPaymentAccount({ businessId: business!.id, userId: userIds[0]!, accountType: "PAYBILL", accountIdentifier: `REC-${suffix}` });
      const [batch] = await database.sql<{ id: string }[]>`
        INSERT INTO import_batches (business_id, payment_account_id, uploaded_by, import_type, original_filename, storage_key, file_hash, file_size_bytes, source_headers, status, total_rows, accepted_rows)
        VALUES (${business!.id}, ${account!.id}, ${userIds[0]!}, 'MPESA_TRANSACTIONS', 'statement.csv', ${`${suffix}.csv`}, ${"a".repeat(64)}, 100, '["Receipt","Account","Amount","Date"]'::jsonb, 'COMPLETED', 1, 1)
        RETURNING id
      `;
      const [row] = await database.sql<{ id: string }[]>`
        INSERT INTO import_rows (business_id, import_batch_id, row_number, raw_data, status, normalized_data)
        VALUES (${business!.id}, ${batch!.id}, 2, '{"Receipt":"RCP-100","Account":"INV-100","Amount":"100.00"}'::jsonb, 'IMPORTED', '{"receiptCode":"RCP-100","accountReference":"INV-100"}'::jsonb)
        RETURNING id
      `;
      const [transaction] = await database.sql<{ id: string }[]>`
        INSERT INTO transactions (business_id, payment_account_id, import_row_id, receipt_code, transaction_type, direction, amount_minor, currency, account_reference, payer_name, payer_phone, transaction_at, source_fingerprint)
        VALUES (${business!.id}, ${account!.id}, ${row!.id}, 'RCP-100', 'PAYMENT', 'CREDIT', 10000, 'KES', 'INV-100', 'Jane Wanjiku', '0712345678', '2026-11-10T08:00:00Z', ${suffix})
        RETURNING id
      `;
      const [reversalRow] = await database.sql<{ id: string }[]>`
        INSERT INTO import_rows (business_id, import_batch_id, row_number, raw_data, status, normalized_data)
        VALUES (${business!.id}, ${batch!.id}, 3, '{"Receipt":"REV-100","Account":"INV-100","Amount":"-100.00"}'::jsonb, 'IMPORTED', '{"receiptCode":"REV-100","accountReference":"INV-100"}'::jsonb)
        RETURNING id
      `;
      await database.sql`
        INSERT INTO transactions (business_id, payment_account_id, import_row_id, receipt_code, transaction_type, direction, amount_minor, currency, account_reference, payer_name, transaction_at, source_fingerprint)
        VALUES (${business!.id}, ${account!.id}, ${reversalRow!.id}, 'REV-100', 'REVERSAL', 'DEBIT', 10000, 'KES', 'INV-100', 'Safaricom', '2026-11-10T09:00:00Z', ${suffix + '-unlinked-reversal'})
      `;
      const invoice = await createPostgresInvoicesRepository(database).createForBusiness({ businessId: business!.id, userId: userIds[0]!, invoiceNumber: "INV-100", customerName: "Jane Wanjiku", customerPhone: "254712345678", amountDueMinor: "10000", issueDate: "2026-11-01", paymentReference: "INV-100" });
      await createPostgresInvoicesRepository(database).createForBusiness({ businessId: business!.id, userId: userIds[0]!, invoiceNumber: `INV-UNPAID-${suffix}`, customerName: "Unpaid Customer", amountDueMinor: "20000", issueDate: "2026-11-02" });
      const partiallyPaidInvoice = await createPostgresInvoicesRepository(database).createForBusiness({ businessId: business!.id, userId: userIds[0]!, invoiceNumber: `INV-PARTIAL-${suffix}`, customerName: "Partially Paid Customer", amountDueMinor: "10000", issueDate: "2026-11-03" });
      const [staleUnpaidException] = await database.sql`INSERT INTO exceptions (business_id,invoice_id,exception_type,status,priority,description) VALUES (${business!.id},${partiallyPaidInvoice!.id},'UNPAID_INVOICE','OPEN','LOW','Legacy incorrect unpaid classification.') RETURNING id`;
      await database.sql`INSERT INTO allocations (business_id,transaction_id,invoice_id,amount_minor,allocation_type,source,idempotency_key,request_fingerprint,created_by) VALUES (${business!.id},${transaction!.id},${partiallyPaidInvoice!.id},4000,'MANUAL','MANUAL_REVIEW',${`partial-${suffix}`},${suffix},${userIds[0]!})`;

      const repository = createPostgresReconciliationRepository(database, webhookPublisher);
      const dataset = await repository.loadInput({ businessId: business!.id, userId: userIds[0]! });
      expect(dataset?.transactions).toHaveLength(1);
      expect(dataset?.transactions[0]).toMatchObject({ id: transaction!.id, availableMinor: 6000n, accountReference: "INV-100", reviewRequiredReason: expect.stringContaining("unlinked M-Pesa reversal") });
      expect(dataset?.invoices).toHaveLength(3);
      expect(dataset?.invoices.find((item) => item.id === partiallyPaidInvoice!.id)).toMatchObject({ status: "PARTIALLY_PAID", outstandingMinor: 6000n });
      const result = reconcileTransactions({ businessId: business!.id, transactions: dataset!.transactions, invoices: dataset!.invoices });
      expect(result.summary).toMatchObject({ transactionCount: 0, matchedCount: 0, suggestedCount: 0, unmatchedCount: 0 });
      expect(result.transactionOutcomes).toEqual(expect.arrayContaining([expect.objectContaining({ transactionId: transaction!.id, outcome: "EXCLUDED", reasonCode: "REVERSAL_REVIEW_REQUIRED" })]));
      // Source reconciliation and its outbox record must be one transaction.
      const attemptedDedupeKeys: string[] = [];
      const failingPublisher: Parameters<typeof createPostgresReconciliationRepository>[1] = {
        async publish(input, tx) {
          if (!tx) throw new Error("Transaction is required for atomic webhook delivery.");
          attemptedDedupeKeys.push(input.dedupeKey);
          await webhookPublisher.publish(input, tx);
          throw new Error("FORCE_RECONCILIATION_OUTBOX_ROLLBACK");
        },
      };
      const failingRepository = createPostgresReconciliationRepository(database, failingPublisher);
      await expect(failingRepository.createRunWithResults({
        businessId: business!.id,
        userId: userIds[0]!,
        idempotencyKey: "atomic-failure-" + suffix,
        dataset: dataset!,
        result,
      })).rejects.toThrow("FORCE_RECONCILIATION_OUTBOX_ROLLBACK");
      const [rolledBackRun] = await database.sql`
        SELECT count(*)::int AS count FROM reconciliation_runs
        WHERE business_id=${business!.id} AND idempotency_key=${"atomic-failure-" + suffix}`;
      const [rolledBackWebhook] = await database.sql`
        SELECT count(*)::int AS count FROM webhook_events
        WHERE business_id=${business!.id} AND dedupe_key=${attemptedDedupeKeys[0] ?? ""}`;
      expect(rolledBackRun?.count).toBe(0);
      expect(rolledBackWebhook?.count).toBe(0);

      const created = await repository.createRunWithResults({ businessId: business!.id, userId: userIds[0]!, idempotencyKey: `run-${suffix}`, dataset: dataset!, result });
      expect(created?.run).toMatchObject({ status: "COMPLETED", matchedCount: 0, suggestedCount: 0, unmatchedCount: 0 });
      expect(created?.proposals).toHaveLength(0);
      const [reconciliationWebhookCount] = await database.sql`
        SELECT count(*)::int AS count FROM webhook_events
        WHERE business_id=${business!.id}
          AND event_type='reconciliation.completed'
          AND dedupe_key=${"reconciliation.completed:" + created!.run.id}`;
      expect(reconciliationWebhookCount?.count).toBe(1);

      expect(created?.results).toEqual(expect.arrayContaining([
        expect.objectContaining({ transactionId: transaction!.id, outcome: "EXCLUDED", reasonCode: "REVERSAL_REVIEW_REQUIRED" }),
        expect.objectContaining({ outcome: "UNPAID_INVOICE", reasonCode: "OUTSTANDING_BALANCE" }),
      ]));
      const [reversalReviewException] = await database.sql<{ count: number }[]>`SELECT COUNT(*)::int AS count FROM exceptions WHERE business_id = ${business!.id} AND transaction_id = ${transaction!.id} AND exception_type = 'REVERSAL_REVIEW' AND status IN ('OPEN','IN_REVIEW')`;
      expect(reversalReviewException!.count).toBe(1);
      const [exceptionCount] = await database.sql<{ count: number }[]>`SELECT COUNT(*)::int AS count FROM exceptions WHERE business_id = ${business!.id} AND exception_type = 'UNPAID_INVOICE' AND status IN ('OPEN','IN_REVIEW')`;
      expect(exceptionCount!.count).toBe(2);
      const rerun = await repository.createRunWithResults({ businessId: business!.id, userId: userIds[0]!, idempotencyKey: `rerun-${suffix}`, dataset: dataset!, result });
      expect(rerun?.run.id).not.toBe(created?.run.id);
      const dedupedExceptionCount = await database.sql<{ count: number }[]>`SELECT COUNT(*)::int AS count FROM exceptions WHERE business_id = ${business!.id} AND exception_type = 'UNPAID_INVOICE' AND status IN ('OPEN','IN_REVIEW')`;
      expect(dedupedExceptionCount[0]!.count).toBe(2);
      const [partialPaymentException] = await database.sql<{ exception_type: string; status: string; description: string }[]>`SELECT exception_type,status,description FROM exceptions WHERE business_id=${business!.id} AND invoice_id=${partiallyPaidInvoice!.id} AND status IN ('OPEN','IN_REVIEW')`;
      expect(partialPaymentException).toMatchObject({ exception_type: "PARTIAL_PAYMENT", status: "OPEN", description: expect.stringContaining("KES 60.00") });
      const [resolvedStaleUnpaid] = await database.sql<{ status: string; resolution_note: string }[]>`SELECT status,resolution_note FROM exceptions WHERE business_id=${business!.id} AND id=${staleUnpaidException!.id}`;
      expect(resolvedStaleUnpaid).toMatchObject({ status: "RESOLVED", resolution_note: expect.stringContaining("partially paid") });
      const exceptionsRepository = createPostgresExceptionsRepository(database, webhookPublisher);
      const viewerInbox = await exceptionsRepository.listForBusiness(business!.id, userIds[1]!);
      expect(viewerInbox).toHaveLength(5);
      const exceptionId = viewerInbox![0]!.id;
      await expect(exceptionsRepository.listForBusiness(business!.id,userIds[2]!)).resolves.toBeNull();
      await expect(exceptionsRepository.assign({businessId:business!.id,exceptionId,userId:userIds[1]!,assignedTo:userIds[1]!})).resolves.toBeNull();
      await expect(exceptionsRepository.resolve({businessId:business!.id,exceptionId,userId:userIds[1]!,note:"Viewer cannot resolve this case.",status:"RESOLVED"})).resolves.toBeNull();
      const assigned = await exceptionsRepository.assign({ businessId: business!.id, exceptionId, userId: userIds[0]!, assignedTo: userIds[1]! });
      expect(assigned).toMatchObject({ status: "IN_REVIEW", assignedTo: userIds[1]! });
      const [assignmentWebhookCount] = await database.sql`
        SELECT count(*)::int AS count FROM webhook_events
        WHERE business_id=${business!.id}
          AND event_type='exception.assigned'
          AND dedupe_key=${["exception.assigned", exceptionId, userIds[1]!].join(":")}`;
      expect(assignmentWebhookCount?.count).toBe(1);
      const resolved = await exceptionsRepository.resolve({ businessId: business!.id, exceptionId, userId: userIds[0]!, note: "Confirmed no payment was received in the imported period.", status: "RESOLVED" });
      expect(resolved).toMatchObject({ status: "RESOLVED", resolvedBy: userIds[0]! });
      const overpaymentInvoice = await createPostgresInvoicesRepository(database).createForBusiness({ businessId: business!.id, userId: userIds[0]!, invoiceNumber: `INV-OVER-${suffix}`, paymentReference: `INV-OVER-${suffix}`, amountDueMinor: "10000", issueDate: "2026-11-01" });
      const [overpaymentRow] = await database.sql<{id:string}[]>`INSERT INTO import_rows (business_id,import_batch_id,row_number,raw_data,status,normalized_data) VALUES (${business!.id},${batch!.id},4,'{}'::jsonb,'IMPORTED','{}'::jsonb) RETURNING id`;
      const [overpaymentTransaction] = await database.sql<{id:string}[]>`INSERT INTO transactions (business_id,payment_account_id,import_row_id,receipt_code,transaction_type,direction,amount_minor,currency,account_reference,payer_name,payer_phone,transaction_at,source_fingerprint) VALUES (${business!.id},${account!.id},${overpaymentRow!.id},${"RCP-OVER-"+suffix},'PAYMENT','CREDIT',12000,'KES',${`INV-OVER-${suffix}`},'Jane Wanjiku','0712345678','2026-11-10T09:00:00Z',${suffix+"-overpayment"}) RETURNING id`;
      const overpaymentDataset = await repository.loadInput({businessId:business!.id,userId:userIds[0]!});
      const overpaymentResult = reconcileTransactions({businessId:business!.id,transactions:overpaymentDataset!.transactions,invoices:overpaymentDataset!.invoices});
      expect(overpaymentResult.transactionOutcomes).toEqual(expect.arrayContaining([expect.objectContaining({transactionId:overpaymentTransaction!.id,reasonCode:"OVERPAYMENT_REVIEW"})]));
      await repository.createRunWithResults({businessId:business!.id,userId:userIds[0]!,idempotencyKey:`overpayment-${suffix}`,dataset:overpaymentDataset!,result:overpaymentResult});
      const [overpaymentException] = await database.sql<{id:string;status:string}[]>`SELECT id,status FROM exceptions WHERE business_id=${business!.id} AND transaction_id=${overpaymentTransaction!.id} AND exception_type='OVERPAYMENT' AND status IN ('OPEN','IN_REVIEW')`;
      expect(overpaymentException?.status).toBe("OPEN");
      await repository.createRunWithResults({businessId:business!.id,userId:userIds[0]!,idempotencyKey:`overpayment-rerun-${suffix}`,dataset:overpaymentDataset!,result:overpaymentResult});
      const [overpaymentExceptionCount] = await database.sql<{count:number}[]>`SELECT COUNT(*)::int AS count FROM exceptions WHERE business_id=${business!.id} AND transaction_id=${overpaymentTransaction!.id} AND exception_type='OVERPAYMENT' AND status IN ('OPEN','IN_REVIEW')`;
      expect(overpaymentExceptionCount!.count).toBe(1);

      const replay = await repository.findRunByIdempotencyKey({ businessId: business!.id, userId: userIds[0]!, idempotencyKey: `run-${suffix}` });
      expect(replay?.run.id).toBe(created?.run.id);
      const duplicate = await repository.createRunWithResults({ businessId: business!.id, userId: userIds[0]!, idempotencyKey: `run-${suffix}`, dataset: dataset!, result });
      expect(duplicate?.run.id).toBe(created?.run.id);
      const otherPeriod = { startDate: "2026-11-01", endDate: "2026-11-30" };
      await expect(repository.findRunByIdempotencyKey({ businessId: business!.id, userId: userIds[0]!, idempotencyKey: `run-${suffix}`, period: otherPeriod })).rejects.toBeInstanceOf(ConflictError);
      await expect(repository.createRunWithResults({ businessId: business!.id, userId: userIds[0]!, idempotencyKey: `run-${suffix}`, period: otherPeriod, dataset: dataset!, result })).rejects.toBeInstanceOf(ConflictError);
      const concurrentKey = `concurrent-${suffix}`;
      const concurrent = await Promise.all([
        repository.createRunWithResults({ businessId: business!.id, userId: userIds[0]!, idempotencyKey: concurrentKey, dataset: dataset!, result }),
        repository.createRunWithResults({ businessId: business!.id, userId: userIds[0]!, idempotencyKey: concurrentKey, dataset: dataset!, result }),
      ]);
      expect(concurrent[0]?.run.id).toBe(concurrent[1]?.run.id);
      await expect(repository.listRuns(business!.id, userIds[1]!, { page: 1, pageSize: 10 })).resolves.toMatchObject({ total: 5, runs: expect.arrayContaining([expect.objectContaining({ businessId: business!.id })]) });
      const secondPage = await repository.listRuns(business!.id, userIds[1]!, { page: 2, pageSize: 2 });
      expect(secondPage).toMatchObject({ total: 5 });
      expect(secondPage?.runs).toHaveLength(2);
      const todayInKenya = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Nairobi", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
      const dateFiltered = await repository.listRuns(business!.id, userIds[1]!, { page: 1, pageSize: 10, startDate: todayInKenya, endDate: todayInKenya });
      expect(dateFiltered).toMatchObject({ total: 5 });
      await database.sql`UPDATE businesses SET timezone='America/Los_Angeles' WHERE id=${business!.id}`;
      const [timezoneRun] = await database.sql`
        INSERT INTO reconciliation_runs (business_id,initiated_by,status,idempotency_key,rules_version,transaction_count,invoice_count,matched_count,suggested_count,unmatched_count,started_at,completed_at)
        VALUES (${business!.id},${userIds[0]!},'COMPLETED',${`timezone-run-${suffix}`},'v2',0,0,0,0,0,'2026-11-10T00:30:00Z','2026-11-10T00:30:01Z')
        RETURNING id
      `;
      const timezoneDateFiltered = await repository.listRuns(business!.id,userIds[1]!,{page:1,pageSize:10,startDate:"2026-11-09",endDate:"2026-11-09"});
      expect(timezoneDateFiltered).toMatchObject({total:1,runs:[expect.objectContaining({id:timezoneRun!.id})]});
      await expect(repository.loadInput({ businessId: business!.id, userId: userIds[1]! })).resolves.toBeNull();
      await expect(repository.loadInput({ businessId: otherBusiness!.id, userId: userIds[2]! })).resolves.toBeNull();
      await expect(repository.findRun(otherBusiness!.id, created!.run.id, userIds[0]!)).resolves.toBeNull();
    } finally {
      for (const id of businessIds) {
        await database.sql`DELETE FROM webhook_deliveries WHERE business_id = ${id}`;
        await database.sql`DELETE FROM webhook_events WHERE business_id = ${id}`;
        await database.sql`DELETE FROM webhook_endpoints WHERE business_id = ${id}`;
        await database.sql`DELETE FROM exceptions WHERE business_id = ${id}`;
        await database.sql`DELETE FROM reconciliation_results WHERE business_id = ${id}`;
        await database.sql`DELETE FROM match_proposals WHERE business_id = ${id}`;
        await database.sql`DELETE FROM reconciliation_runs WHERE business_id = ${id}`;
        await database.sql`DELETE FROM audit_events WHERE business_id = ${id}`;
        await database.sql`DELETE FROM allocation_reversals WHERE business_id = ${id}`;
        await database.sql`DELETE FROM allocations WHERE business_id = ${id}`;
        await database.sql`DELETE FROM transactions WHERE business_id = ${id}`;
        await database.sql`DELETE FROM invoices WHERE business_id = ${id}`;
        await database.sql`DELETE FROM import_rows WHERE business_id = ${id}`;
        await database.sql`DELETE FROM import_batches WHERE business_id = ${id}`;
        await database.sql`DELETE FROM payment_accounts WHERE business_id = ${id}`;
        await database.sql`DELETE FROM businesses WHERE id = ${id}`;
      }
      if (workspaceId) await database.sql`DELETE FROM workspaces WHERE id = ${workspaceId}`;
      for (const id of userIds) await database.sql`DELETE FROM users WHERE id = ${id}`;
      await database.close();
    }
  });
});
