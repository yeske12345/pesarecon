import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { ConflictError } from "@ujumu/shared";
import { createDatabase } from "@ujumu/database";
import { createPostgresWorkspaceRepository } from "../workspaces/workspaces.repository.js";
import { createPostgresBusinessesRepository } from "../businesses/businesses.repository.js";
import { createPostgresImportsRepository } from "./imports.repository.js";

const databaseUrl = process.env.DATABASE_URL;
const describeWithDatabase = databaseUrl ? describe : describe.skip;

describeWithDatabase("imports PostgreSQL integration", () => {
  it("stores raw statement rows with business isolation, duplicate-file protection and cancellation", async () => {
    if (!databaseUrl) throw new Error("DATABASE_URL is required");
    const database = createDatabase({ url: databaseUrl, maxConnections: 3 });
    const suffix = randomUUID();
    const userIds: string[] = [];
    let workspaceId: string | undefined;
    let businessId: string | undefined;
    let paymentAccountId: string | undefined;
    const fileHash = "a".repeat(64);
    try {
      for (const label of ["owner", "outsider", "viewer"]) {
        const [user] = await database.sql<{ id: string }[]>`INSERT INTO users (email, password_hash, full_name) VALUES (${`${label}-${suffix}@example.test`}, 'test-hash', 'Import Integration') RETURNING id`;
        if (!user) throw new Error("Could not create integration user");
        userIds.push(user.id);
      }
      const workspaces = createPostgresWorkspaceRepository(database);
      const workspace = await workspaces.createForUser({ userId: userIds[0]!, name: `Import Workspace ${suffix}` });
      workspaceId = workspace.id;
      await database.sql`INSERT INTO workspace_memberships (workspace_id, user_id, role) VALUES (${workspace.id}, ${userIds[2]!}, 'MEMBER')`;
      const businesses = createPostgresBusinessesRepository(database);
      const business = await businesses.createForWorkspace({ userId: userIds[0]!, workspaceId: workspace.id, name: `Import Client ${suffix}` });
      if (!business) throw new Error("Could not create business");
      businessId = business.id;
      const account = await businesses.createPaymentAccount({ userId: userIds[0]!, businessId: business.id, accountType: "PAYBILL", accountIdentifier: `IMP-${suffix}` });
      if (!account) throw new Error("Could not create payment account");
      paymentAccountId = account.id;
      await database.sql`INSERT INTO business_memberships (business_id, user_id, role) VALUES (${business.id}, ${userIds[2]!}, 'VIEWER')`;

      const repository = createPostgresImportsRepository(database);
      const input = {
        businessId: business.id, userId: userIds[0]!, paymentAccountId: account.id,
        importType: "MPESA_TRANSACTIONS" as const, originalFilename: "statement.csv", storageKey: `${randomUUID()}.csv`,
        fileHash, fileSizeBytes: 64, sourceHeaders: ["Receipt", "Paid In"], worksheetName: null, columnMapping: { receiptCode: 0, paidIn: 1 },
        rows: [{ rowNumber: 2, values: ["QX123", "1500"] }, { rowNumber: 4, values: ["QX124", "2500"] }, { rowNumber: 5, values: ["QX124", "2500"] }],
      };
      const batch = await repository.createBatchWithRows(input);
      expect(batch).toMatchObject({ businessId: business.id, paymentAccountId: account.id, status: "UPLOADED", totalRows: 3, sourceHeaders: ["Receipt", "Paid In"], columnMapping: { receiptCode: 0, paidIn: 1 } });
      await expect(repository.createBatchWithRows({ ...input, storageKey: `${randomUUID()}.csv` })).rejects.toBeInstanceOf(ConflictError);
      expect(await repository.listForBusiness(business.id, userIds[0]!)).toHaveLength(1);
      expect(await repository.listForBusiness(business.id, userIds[1]!)).toBeNull();
      expect(await repository.listForBusiness(business.id, userIds[2]!)).toHaveLength(1);
      const details = await repository.findForBusiness(business.id, batch!.id, userIds[0]!);
      expect(details?.previewRows).toHaveLength(3);
      expect(details?.previewRows.map((row) => row.rowNumber)).toEqual([2, 4, 5]);
      expect(details?.previewRows[0]).toMatchObject({ values: ["QX123", "1500"], status: "PENDING", normalizedData: null, errors: [] });
      expect(await repository.findForBusiness(business.id, batch!.id, userIds[1]!)).toBeNull();
      const validationSource = await repository.getForValidation(business.id, batch!.id, userIds[0]!);
      expect(validationSource?.rows).toHaveLength(3);
      expect(await repository.findExistingReceiptCodes(business.id, ["QX123"])).toEqual([]);
      const validationResults = [
        { rowNumber: 2, status: "VALID" as const, normalizedData: { receiptCode: "QX123", amountMinor: "150000", currency: "KES" as const, direction: "CREDIT" as const, transactionType: "PAYMENT" as const, transactionAt: "2026-11-28T11:05:06.000Z", payerName: null, payerPhone: "254712345678", accountReference: null, details: null }, errorDetails: [] },
        { rowNumber: 4, status: "VALID" as const, normalizedData: { receiptCode: "QX124", amountMinor: "250000", currency: "KES" as const, direction: "CREDIT" as const, transactionType: "PAYMENT" as const, transactionAt: null, payerName: null, payerPhone: null, accountReference: null, details: null }, errorDetails: [] },
        { rowNumber: 5, status: "DUPLICATE" as const, normalizedData: { receiptCode: "QX124", amountMinor: "250000", currency: "KES" as const, direction: "CREDIT" as const, transactionType: "PAYMENT" as const, transactionAt: null, payerName: null, payerPhone: null, accountReference: null, details: null }, errorDetails: [{ code: "DUPLICATE_RECEIPT", message: "Duplicate receipt" }] },
      ];
      await expect(repository.saveValidationResults({ businessId: business.id, batchId: batch!.id, userId: userIds[0]!, mapping: { receiptCode: 0, paidIn: 1 }, results: validationResults, acceptedRows: 2, rejectedRows: 0, duplicateRows: 1, possibleDuplicateRows: 0 })).resolves.toMatchObject({ status: "READY_FOR_CONFIRMATION", acceptedRows: 2, duplicateRows: 1, columnMapping: { receiptCode: 0, paidIn: 1 } });
      const validatedDetails = await repository.findForBusiness(business.id, batch!.id, userIds[0]!);
      expect(validatedDetails?.previewRows.map((row) => row.status)).toEqual(["VALID", "VALID", "DUPLICATE"]);
      expect(validatedDetails?.previewRows[2]?.errors?.[0]?.code).toBe("DUPLICATE_RECEIPT");
      expect(await repository.getForValidation(business.id, batch!.id, userIds[2]!)).toBeNull();
      expect(await repository.createBatchWithRows({ ...input, userId: userIds[2]!, fileHash: "b".repeat(64), storageKey: `${randomUUID()}.csv` })).toBeNull();
      const confirmed = await repository.confirmForBusiness(business.id, batch!.id, userIds[0]!);
      expect(confirmed).toMatchObject({ status: "COMPLETED_WITH_ERRORS", acceptedRows: 2, rejectedRows: 0, duplicateRows: 1 });
      const transactions = await database.sql<Array<{ receiptCode: string; amountMinor: string; direction: string }>>`SELECT receipt_code AS "receiptCode", amount_minor::text AS "amountMinor", direction FROM transactions WHERE business_id = ${business.id} ORDER BY receipt_code`;
      expect(transactions).toEqual([
        { receiptCode: "QX123", amountMinor: "150000", direction: "CREDIT" },
        { receiptCode: "QX124", amountMinor: "250000", direction: "CREDIT" },
      ]);
      await database.sql`UPDATE transactions SET receipt_code = 'qx123' WHERE business_id = ${business.id} AND receipt_code = 'QX123'`;
      expect(await repository.findExistingReceiptCodes(business.id, ["QX123"])).toEqual(["qx123"]);
      const rowStates = await database.sql<Array<{ status: string }>>`SELECT status FROM import_rows WHERE business_id = ${business.id} AND import_batch_id = ${batch!.id} ORDER BY row_number`;
      expect(rowStates.map((row) => row.status)).toEqual(["IMPORTED", "IMPORTED", "DUPLICATE"]);
      await expect(repository.confirmForBusiness(business.id, batch!.id, userIds[0]!)).resolves.toBeNull();
      const audit = await database.sql<Array<{ count: number }>>`SELECT count(*)::int AS count FROM audit_events WHERE business_id = ${business.id} AND entity_id = ${batch!.id} AND action = 'IMPORT_CONFIRMED'`;
      expect(audit[0]?.count).toBe(1);
      const concurrentInput = { ...input, fileHash: "d".repeat(64), rows: [{ rowNumber: 2, values: ["QX200", "100"] }] };
      const concurrentA = await repository.createBatchWithRows(concurrentInput);
      const concurrentB = await repository.createBatchWithRows({ ...concurrentInput, fileHash: "e".repeat(64), storageKey: `${randomUUID()}.csv` });
      const concurrentNormalized = { receiptCode: "QX200", amountMinor: "10000", currency: "KES" as const, direction: "CREDIT" as const, transactionType: "PAYMENT" as const, transactionAt: null, payerName: null, payerPhone: null, accountReference: null, details: null };
      for (const concurrentBatch of [concurrentA!, concurrentB!]) {
        await repository.saveValidationResults({ businessId: business.id, batchId: concurrentBatch.id, userId: userIds[0]!, mapping: { receiptCode: 0, paidIn: 1 }, results: [{ rowNumber: 2, status: "VALID", normalizedData: concurrentNormalized, errorDetails: [] }], acceptedRows: 1, rejectedRows: 0, duplicateRows: 0, possibleDuplicateRows: 0 });
      }
      const concurrentResults = await Promise.all([
        repository.confirmForBusiness(business.id, concurrentA!.id, userIds[0]!),
        repository.confirmForBusiness(business.id, concurrentB!.id, userIds[0]!),
      ]);
      expect(concurrentResults.map((result) => result?.status).sort()).toEqual(["COMPLETED", "COMPLETED_WITH_ERRORS"]);
      const concurrentTransactions = await database.sql<Array<{ count: number }>>`SELECT count(*)::int AS count FROM transactions WHERE business_id = ${business.id} AND receipt_code = 'QX200'`;
      expect(concurrentTransactions[0]?.count).toBe(1);

      // Simulate two accountants previewing receipt-less rows before either confirms.
      // Both validations see no existing transaction, so confirmation must recheck under a business lock.
      const receiptlessInput = {
        ...input, fileHash: "j".repeat(64), storageKey: `${randomUUID()}.csv`,
        sourceHeaders: ["Paid In", "Phone Number", "Completion Time"],
        columnMapping: { paidIn: 0, payerPhone: 1, transactionAt: 2 },
        rows: [{ rowNumber: 2, values: ["200.00", "0711111111", "28/11/2026 15:00:00"] }],
      };
      const receiptlessA = await repository.createBatchWithRows(receiptlessInput);
      const receiptlessB = await repository.createBatchWithRows({ ...receiptlessInput, fileHash: "k".repeat(64), storageKey: `${randomUUID()}.csv` });
      const receiptlessNormalized = { receiptCode: null, amountMinor: "20000", currency: "KES" as const, direction: "CREDIT" as const, transactionType: "PAYMENT" as const, transactionAt: "2026-11-28T12:00:00.000Z", payerName: null, payerPhone: "254711111111", accountReference: null, details: null };
      for (const receiptlessBatch of [receiptlessA!, receiptlessB!]) {
        await repository.saveValidationResults({ businessId: business.id, batchId: receiptlessBatch.id, userId: userIds[0]!, mapping: receiptlessInput.columnMapping, results: [{ rowNumber: 2, status: "VALID", normalizedData: receiptlessNormalized, errorDetails: [] }], acceptedRows: 1, rejectedRows: 0, duplicateRows: 0, possibleDuplicateRows: 0 });
      }
      const receiptlessResults = await Promise.allSettled([
        repository.confirmForBusiness(business.id, receiptlessA!.id, userIds[0]!),
        repository.confirmForBusiness(business.id, receiptlessB!.id, userIds[0]!),
      ]);
      expect(receiptlessResults.filter((result) => result.status === "fulfilled" && result.value?.status === "COMPLETED")).toHaveLength(1);
      expect(receiptlessResults.filter((result) => result.status === "rejected")).toHaveLength(1);
      const receiptlessTransactions = await database.sql<Array<{ count: number }>>`SELECT count(*)::int AS count FROM transactions WHERE business_id = ${business.id} AND receipt_code IS NULL AND amount_minor = 20000 AND payer_phone = '254711111111'`;
      expect(receiptlessTransactions[0]?.count).toBe(1);

      const rollbackBatch = await repository.createBatchWithRows({ ...input, fileHash: "f".repeat(64), storageKey: `${randomUUID()}.csv`, rows: [{ rowNumber: 2, values: ["QX300", "100"] }] });
      const invalidNormalized = { receiptCode: "QX300", amountMinor: "10000", currency: "KES" as const, direction: "CREDIT" as const, transactionType: "PAYMENT" as const, transactionAt: null, payerName: null, payerPhone: "9".repeat(51), accountReference: null, details: null };
      await repository.saveValidationResults({ businessId: business.id, batchId: rollbackBatch!.id, userId: userIds[0]!, mapping: { receiptCode: 0, paidIn: 1 }, results: [{ rowNumber: 2, status: "VALID", normalizedData: invalidNormalized, errorDetails: [] }], acceptedRows: 1, rejectedRows: 0, duplicateRows: 0, possibleDuplicateRows: 0 });
      await expect(repository.confirmForBusiness(business.id, rollbackBatch!.id, userIds[0]!)).rejects.toBeDefined();
      const rollbackState = await repository.findForBusiness(business.id, rollbackBatch!.id, userIds[0]!);
      expect(rollbackState?.batch.status).toBe("READY_FOR_CONFIRMATION");
      expect(rollbackState?.previewRows[0]?.status).toBe("VALID");
      const rolledBackTransactions = await database.sql<Array<{ count: number }>>`SELECT count(*)::int AS count FROM transactions WHERE business_id = ${business.id} AND receipt_code = 'QX300'`;
      expect(rolledBackTransactions[0]?.count).toBe(0);
      const rollbackAudit = await database.sql<Array<{ count: number }>>`SELECT count(*)::int AS count FROM audit_events WHERE business_id = ${business.id} AND entity_id = ${rollbackBatch!.id}`;
      expect(rollbackAudit[0]?.count).toBe(0);

      const candidateInput = {
        ...input, fileHash: "g".repeat(64), storageKey: `${randomUUID()}.csv`,
        sourceHeaders: ["Paid In", "Phone Number", "Completion Time"],
        columnMapping: { paidIn: 0, payerPhone: 1, transactionAt: 2 },
        rows: [{ rowNumber: 2, values: ["1500.00", "0712345678", "28/11/2026 14:06:00"] }],
      };
      const candidateBatch = await repository.createBatchWithRows(candidateInput);
      const candidateSource = await repository.getForValidation(business.id, candidateBatch!.id, userIds[0]!);
      const candidateRows = await repository.findPotentialDuplicateCandidates(business.id, [{ rowNumber: 2, amountMinor: "150000", payerPhone: "254712345678", transactionAt: "2026-11-28T11:06:00.000Z", direction: "CREDIT" }]);
      expect(candidateRows).toHaveLength(1);
      expect(candidateRows[0]).toMatchObject({ rowNumber: 2, candidates: [expect.objectContaining({ receiptCode: "qx123", amountMinor: "150000", payerPhone: "254712345678" })] });
      const possibleData = { receiptCode: null, amountMinor: "150000", currency: "KES" as const, direction: "CREDIT" as const, transactionType: "PAYMENT" as const, transactionAt: "2026-11-28T11:06:00.000Z", payerName: null, payerPhone: "254712345678", accountReference: null, details: null };
      await repository.saveValidationResults({ businessId: business.id, batchId: candidateBatch!.id, userId: userIds[0]!, mapping: candidateInput.columnMapping, results: [{ rowNumber: 2, status: "POSSIBLE_DUPLICATE", normalizedData: possibleData, errorDetails: [{ code: "POSSIBLE_DUPLICATE", message: "Review this possible duplicate.", candidateTransactions: candidateRows[0]!.candidates }] }], acceptedRows: 0, rejectedRows: 0, duplicateRows: 0, possibleDuplicateRows: 1 });
      await expect(repository.confirmForBusiness(business.id, candidateBatch!.id, userIds[0]!)).rejects.toThrow("Review all possible duplicate rows");
      const resolvedCandidate = await repository.resolvePotentialDuplicate({ businessId: business.id, batchId: candidateBatch!.id, rowId: candidateSource!.rows[0]!.id, userId: userIds[0]!, decision: "IMPORT" });
      expect(resolvedCandidate).toMatchObject({ possibleDuplicateRows: 0, acceptedRows: 1 });
      await expect(repository.confirmForBusiness(business.id, candidateBatch!.id, userIds[0]!)).resolves.toMatchObject({ status: "COMPLETED", acceptedRows: 1 });
      const candidateTransaction = await database.sql<Array<{ count: number }>>`SELECT count(*)::int AS count FROM transactions WHERE business_id = ${business.id} AND receipt_code IS NULL AND payer_phone = '254712345678' AND amount_minor = 150000`;
      expect(candidateTransaction[0]?.count).toBe(1);

      const skipBatch = await repository.createBatchWithRows({ ...candidateInput, fileHash: "h".repeat(64), storageKey: `${randomUUID()}.csv` });
      const skipSource = await repository.getForValidation(business.id, skipBatch!.id, userIds[0]!);
      await repository.saveValidationResults({ businessId: business.id, batchId: skipBatch!.id, userId: userIds[0]!, mapping: candidateInput.columnMapping, results: [{ rowNumber: 2, status: "POSSIBLE_DUPLICATE", normalizedData: possibleData, errorDetails: [{ code: "POSSIBLE_DUPLICATE", message: "Review this possible duplicate." }] }], acceptedRows: 0, rejectedRows: 0, duplicateRows: 0, possibleDuplicateRows: 1 });
      const skippedCandidate = await repository.resolvePotentialDuplicate({ businessId: business.id, batchId: skipBatch!.id, rowId: skipSource!.rows[0]!.id, userId: userIds[0]!, decision: "SKIP" });
      expect(skippedCandidate).toMatchObject({ possibleDuplicateRows: 0, acceptedRows: 0, duplicateRows: 1 });
      const skippedState = await repository.findForBusiness(business.id, skipBatch!.id, userIds[0]!);
      expect(skippedState?.previewRows[0]?.status).toBe("DUPLICATE");

      const cancellable = await repository.createBatchWithRows({ ...input, fileHash: "c".repeat(64), storageKey: `${randomUUID()}.csv` });
      await expect(repository.cancelForBusiness(business.id, cancellable!.id, userIds[0]!)).resolves.toMatchObject({ status: "CANCELLED" });
      await expect(repository.cancelForBusiness(business.id, cancellable!.id, userIds[0]!)).resolves.toBeNull();
    } finally {
      if (businessId) {
        await database.sql`DELETE FROM audit_events WHERE business_id = ${businessId}`;
        await database.sql`DELETE FROM transactions WHERE business_id = ${businessId}`;
        await database.sql`DELETE FROM import_rows WHERE business_id = ${businessId}`;
        await database.sql`DELETE FROM import_batches WHERE business_id = ${businessId}`;
        await database.sql`DELETE FROM payment_accounts WHERE business_id = ${businessId}`;
        await database.sql`DELETE FROM businesses WHERE id = ${businessId}`;
      }
      if (workspaceId) await database.sql`DELETE FROM workspaces WHERE id = ${workspaceId}`;
      for (const id of userIds) await database.sql`DELETE FROM users WHERE id = ${id}`;
      await database.close();
    }
  });
});
