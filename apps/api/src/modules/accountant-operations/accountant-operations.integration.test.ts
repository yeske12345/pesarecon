import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createDatabase } from "@ujumu/database";
import { createPostgresWorkspaceRepository } from "../workspaces/workspaces.repository.js";
import { createPostgresBusinessesRepository } from "../businesses/businesses.repository.js";
import { createPostgresAccountantOperationsRepository } from "./accountant-operations.repository.js";
import { createAccountantOperationsService } from "./accountant-operations.service.js";

const databaseUrl = process.env.DATABASE_URL;
const describeWithDatabase = databaseUrl ? describe : describe.skip;

describeWithDatabase("accountant operations PostgreSQL timezone integration", () => {
  it("uses the client timezone for M-Pesa evidence dates and month-end activity counts", async () => {
    if (!databaseUrl) throw new Error("DATABASE_URL is required");
    const database = createDatabase({ url: databaseUrl, maxConnections: 4 });
    const suffix = randomUUID();
    let userId: string | undefined;
    let workspaceId: string | undefined;
    let businessId: string | undefined;
    try {
      const [user] = await database.sql`INSERT INTO users (email,password_hash,full_name) VALUES (${`accountant-tz-${suffix}@example.test`},'hash','Timezone Accountant') RETURNING id`;
      const actorId = user!.id;
      userId = actorId;
      const workspace = await createPostgresWorkspaceRepository(database).createForUser({ userId: actorId, name: `Timezone Practice ${suffix}` });
      const workspaceKey = workspace.id;
      workspaceId = workspaceKey;
      const business = await createPostgresBusinessesRepository(database).createForWorkspace({ userId: actorId, workspaceId: workspaceKey, name: `Timezone Client ${suffix}` });
      const clientId = business!.id;
      businessId = clientId;
      await database.sql`UPDATE businesses SET timezone='America/Los_Angeles' WHERE id=${clientId}`;
      const account = await createPostgresBusinessesRepository(database).createPaymentAccount({ businessId: clientId, userId: actorId, accountType: "PAYBILL", accountIdentifier: `TZ-${suffix}` });
      const [batch] = await database.sql`
        INSERT INTO import_batches (business_id,payment_account_id,uploaded_by,import_type,original_filename,storage_key,file_hash,file_size_bytes,source_headers,status,total_rows,accepted_rows)
        VALUES (${clientId},${account!.id},${actorId},'MPESA_TRANSACTIONS','timezone.csv',${`${suffix}.csv`},${suffix.replaceAll('-','').padEnd(64,'a').slice(0,64)},100,'[]'::jsonb,'COMPLETED',1,1)
        RETURNING id
      `;
      const [row] = await database.sql`
        INSERT INTO import_rows (business_id,import_batch_id,row_number,raw_data,status,normalized_data)
        VALUES (${clientId},${batch!.id},2,'{}'::jsonb,'IMPORTED','{}'::jsonb) RETURNING id
      `;
      const [transaction] = await database.sql`
        INSERT INTO transactions (business_id,payment_account_id,import_row_id,receipt_code,transaction_type,direction,amount_minor,currency,transaction_at,source_fingerprint)
        VALUES (${clientId},${account!.id},${row!.id},${`TZ-${suffix}`},'PAYMENT','CREDIT',2500,'KES','2026-12-01T00:30:00Z',${`${suffix}-transaction`})
        RETURNING id
      `;

      const repository = createPostgresAccountantOperationsRepository(database);
      const evidence = await repository.getEvidence(clientId, "2026-11", actorId);
      expect(evidence?.mpesaReceipts).toContainEqual(expect.objectContaining({ id: transaction!.id, transactionDate: "2026-11-30", amountMinor: "2500" }));
      const closes = await repository.listWorkspaceCloses(workspaceKey, "2026-11", actorId);
      expect(closes).toHaveLength(1);
      expect(closes?.[0]?.timezone).toBe("America/Los_Angeles");
      expect(closes?.[0]?.counts.mpesaTransactions).toBe(1);
    } finally {
      if (businessId) {
        await database.sql`DELETE FROM transactions WHERE business_id=${businessId}`;
        await database.sql`DELETE FROM import_rows WHERE business_id=${businessId}`;
        await database.sql`DELETE FROM import_batches WHERE business_id=${businessId}`;
        await database.sql`DELETE FROM payment_accounts WHERE business_id=${businessId}`;
        await database.sql`DELETE FROM businesses WHERE id=${businessId}`;
      }
      if (workspaceId) await database.sql`DELETE FROM workspaces WHERE id=${workspaceId}`;
      if (userId) await database.sql`DELETE FROM users WHERE id=${userId}`;
      await database.close();
    }
  });

  it("persists bank and eTIMS imports, deduplicates them, matches evidence and audits accountant review", async () => {
    if (!databaseUrl) throw new Error("DATABASE_URL is required");
    const database = createDatabase({ url: databaseUrl, maxConnections: 6 });
    const uploadDirectory = await mkdtemp(join(tmpdir(), "ujumu-accountant-evidence-"));
    const suffix = randomUUID();
    let userId: string | undefined;
    let workspaceId: string | undefined;
    let businessId: string | undefined;
    try {
      const [user] = await database.sql<{ id: string }[]>`
        INSERT INTO users (email, password_hash, full_name)
        VALUES (${`accountant-evidence-${suffix}@example.test`}, 'test-hash', 'Evidence Accountant')
        RETURNING id
      `;
      userId = user!.id;
      const workspace = await createPostgresWorkspaceRepository(database).createForUser({
        userId: userId,
        name: `Evidence Practice ${suffix}`,
      });
      workspaceId = workspace.id;
      const business = await createPostgresBusinessesRepository(database).createForWorkspace({
        userId,
        workspaceId,
        name: `Evidence Client ${suffix}`,
      });
      businessId = business!.id;

      const repository = createPostgresAccountantOperationsRepository(database);
      const service = createAccountantOperationsService(repository, {
        uploadDirectory,
        maxFileSizeBytes: 1_024 * 1_024,
        maxRows: 100,
        maxColumns: 40,
      });
      const bankCsv = [
        "Account Name: Synthetic Operating Account",
        "Currency: KES",
        "Date,Value Date,Narration,Reference,Debit,Credit,Running Balance",
        "02/11/2026,02/11/2026,CUSTOMER RECEIPT INV-1001,INV-1001,,11600.00,31600.00",
        "03/11/2026,03/11/2026,SUPPLIER PAYMENT SUP-881,SUP-881,20880.00,,10720.00",
      ].join("\n") + "\n";
      const salesCsv = [
        "Invoice Date,Invoice Number,CU Invoice Number,Buyer PIN,Buyer Name,Item Description,Taxable Amount,VAT Amount,Total Amount,Transaction Type",
        "02/11/2026,INV-1001,KRAMW001202600001,P051000001A,Amani Hardware Ltd,Cement and steel fittings,10000.00,1600.00,11600.00,Sale",
      ].join("\n") + "\n";
      const purchasesCsv = [
        "Invoice Date,Invoice Number,CU Invoice Number,Supplier PIN,Supplier Name,Supply Description,Taxable Amount,VAT Amount,Total Amount",
        "03/11/2026,SUP-881,KRAMW009202600011,P051000003C,Rift Valley Wholesalers,Wholesale stock items,18000.00,2880.00,20880.00",
      ].join("\n") + "\n";
      const bankUpload = await service.upload({
        businessId,
        userId,
        sourceType: "BANK_STATEMENT",
        filename: `bank-${suffix}.csv`,
        buffer: Buffer.from(bankCsv),
      }) as { batch: { id: string; status: string; totalRows: number; acceptedRows: number; rejectedRows: number }; balanceSummary: { openingBalanceMinor: string | null; closingBalanceMinor: string | null; mismatchRows: number[] } };
      expect(bankUpload.batch).toMatchObject({ status: "UPLOADED", totalRows: 2, acceptedRows: 2, rejectedRows: 0 });
      expect(bankUpload.balanceSummary).toMatchObject({
        openingBalanceMinor: "2000000",
        closingBalanceMinor: "1072000",
        mismatchRows: [],
      });
      const bankBatchId = bankUpload.batch.id;
      const bankDetail = await service.get(businessId, bankBatchId, userId) as { batch: { id: string }; rows: Array<{ status: string }> };
      expect(bankDetail.batch.id).toBe(bankBatchId);
      expect(bankDetail.rows).toHaveLength(2);
      expect(await service.get(businessId, bankBatchId, randomUUID())).toBeNull();
      expect(await service.confirm(businessId, bankBatchId, randomUUID())).toBeNull();
      const bankConfirmed = await service.confirm(businessId, bankBatchId, userId) as { id: string; status: string; acceptedRows: number; duplicateRows: number };
      expect(bankConfirmed).toMatchObject({ id: bankBatchId, status: "COMPLETED", acceptedRows: 2, duplicateRows: 0 });
      const bankReplay = await service.confirm(businessId, bankBatchId, userId) as { id: string; status: string };
      expect(bankReplay).toMatchObject({ id: bankBatchId, status: "COMPLETED" });
      await expect(service.upload({
        businessId,
        userId,
        sourceType: "BANK_STATEMENT",
        filename: `bank-copy-${suffix}.csv`,
        buffer: Buffer.from(bankCsv),
      })).rejects.toMatchObject({ name: "ConflictError" });
      const salesUpload = await service.upload({
        businessId,
        userId,
        sourceType: "ETIMS_SALES",
        filename: `sales-${suffix}.csv`,
        buffer: Buffer.from(salesCsv),
      }) as { batch: { id: string; acceptedRows: number; rejectedRows: number } };
      const salesConfirmed = await service.confirm(businessId, salesUpload.batch.id, userId) as { status: string; acceptedRows: number };
      expect(salesConfirmed).toMatchObject({ status: "COMPLETED", acceptedRows: 1 });
      const purchasesUpload = await service.upload({
        businessId,
        userId,
        sourceType: "ETIMS_PURCHASES",
        filename: `purchases-${suffix}.csv`,
        buffer: Buffer.from(purchasesCsv),
      }) as { batch: { id: string; acceptedRows: number; rejectedRows: number } };
      const purchasesConfirmed = await service.confirm(businessId, purchasesUpload.batch.id, userId) as { status: string; acceptedRows: number };
      expect(purchasesConfirmed).toMatchObject({ status: "COMPLETED", acceptedRows: 1 });
      const batches = await service.list(businessId, userId) as Array<{ sourceType: string; status: string }>;
      expect(batches).toHaveLength(3);
      expect(batches.every((batch) => batch.status === "COMPLETED")).toBe(true);
      expect(batches.map((batch) => batch.sourceType).sort()).toEqual(["BANK_STATEMENT", "ETIMS_PURCHASES", "ETIMS_SALES"]);

      const evidence = await repository.getEvidence(businessId, "2026-11", userId);
      expect(evidence?.bankEntries).toHaveLength(2);
      expect(evidence?.bankEntries.every((entry) => entry.isReviewed === false)).toBe(true);
      expect(evidence?.etimsRecords).toHaveLength(2);
      const customerReceipt = evidence?.bankEntries.find((entry) => entry.reference === "INV-1001");
      const supplierPayment = evidence?.bankEntries.find((entry) => entry.reference === "SUP-881");
      const sale = evidence?.etimsRecords.find((record) => record.invoiceNumber === "INV-1001");
      const purchase = evidence?.etimsRecords.find((record) => record.invoiceNumber === "SUP-881");
      expect(customerReceipt).toBeDefined();
      expect(supplierPayment).toBeDefined();
      expect(sale).toBeDefined();
      expect(purchase).toBeDefined();
      const reconciliation = await service.reconcile(businessId, "2026-11", userId) as {
        findings: Array<{ etimsRecordId: string; status: string; bankEntryId: string | null }>;
        bankEntriesNeedingReview: Array<{ id: string }>;
        etimsRecordsNeedingReview: Array<{ id: string }>;
      };
      expect(reconciliation.findings).toEqual(expect.arrayContaining([
        expect.objectContaining({ etimsRecordId: sale!.id, status: "MATCHED_BY_REFERENCE", bankEntryId: customerReceipt!.id }),
        expect.objectContaining({ etimsRecordId: purchase!.id, status: "MATCHED_BY_REFERENCE", bankEntryId: supplierPayment!.id }),
      ]));
      expect(reconciliation.bankEntriesNeedingReview).toHaveLength(2);
      expect(reconciliation.etimsRecordsNeedingReview).toHaveLength(0);
      const reviewedSale = await service.reviewEvidence({
        businessId, userId, period: "2026-11", reviewType: "ETIMS_BANK", status: "CONFIRMED",
        bankEntryId: customerReceipt!.id, etimsRecordId: sale!.id, batchId: null,
        matchedMpesaTransactionIds: [], note: "Verified sales invoice reference and customer bank credit.",
      }) as { status: string; id: string };
      const reviewedPurchase = await service.reviewEvidence({
        businessId, userId, period: "2026-11", reviewType: "ETIMS_BANK", status: "CONFIRMED",
        bankEntryId: supplierPayment!.id, etimsRecordId: purchase!.id, batchId: null,
        matchedMpesaTransactionIds: [], note: "Verified supplier invoice reference and outgoing bank payment.",
      }) as { status: string; id: string };
      expect(reviewedSale.status).toBe("CONFIRMED");
      expect(reviewedPurchase.status).toBe("CONFIRMED");
      const finalEvidence = await repository.getEvidence(businessId, "2026-11", userId);
      expect(finalEvidence?.bankEntries.every((entry) => entry.isReviewed)).toBe(true);
      const finalReconciliation = await service.reconcile(businessId, "2026-11", userId) as {
        bankEntriesNeedingReview: Array<{ id: string }>;
        etimsRecordsNeedingReview: Array<{ id: string }>;
      };
      expect(finalReconciliation.bankEntriesNeedingReview).toHaveLength(0);
      expect(finalReconciliation.etimsRecordsNeedingReview).toHaveLength(0);
      const persisted = await database.sql<Array<{ bankCount: number; etimsCount: number; reviewCount: number; auditCount: number }>>`
        SELECT
          (SELECT count(*)::int FROM bank_statement_entries WHERE business_id = ${businessId}) AS "bankCount",
          (SELECT count(*)::int FROM etims_records WHERE business_id = ${businessId}) AS "etimsCount",
          (SELECT count(*)::int FROM accountant_evidence_reviews WHERE business_id = ${businessId}) AS "reviewCount",
          (SELECT count(*)::int FROM audit_events WHERE business_id = ${businessId} AND action = 'ACCOUNTANT_EVIDENCE_MATCH_CONFIRMED') AS "auditCount"
      `;
      expect(persisted[0]).toMatchObject({ bankCount: 2, etimsCount: 2, reviewCount: 2, auditCount: 2 });
      const foreign = await repository.getEvidence(businessId, "2026-11", randomUUID());
      expect(foreign).toBeNull();
    } finally {
      if (businessId) {
        await database.sql`DELETE FROM accountant_evidence_reviews WHERE business_id = ${businessId}`;
        await database.sql`DELETE FROM bank_statement_entries WHERE business_id = ${businessId}`;
        await database.sql`DELETE FROM etims_records WHERE business_id = ${businessId}`;
        await database.sql`DELETE FROM accountant_import_rows WHERE business_id = ${businessId}`;
        await database.sql`DELETE FROM accountant_import_batches WHERE business_id = ${businessId}`;
        await database.sql`DELETE FROM audit_events WHERE business_id = ${businessId}`;
        await database.sql`DELETE FROM businesses WHERE id = ${businessId}`;
      }
      if (workspaceId) await database.sql`DELETE FROM workspaces WHERE id = ${workspaceId}`;
      if (userId) await database.sql`DELETE FROM users WHERE id = ${userId}`;
      await rm(uploadDirectory, { recursive: true, force: true });
      await database.close();
    }
  });
});
