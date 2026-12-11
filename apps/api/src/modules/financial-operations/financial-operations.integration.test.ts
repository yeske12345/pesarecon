import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createDatabase } from "@ujumu/database";
import { ConflictError } from "@ujumu/shared";
import { createPostgresWorkspaceRepository } from "../workspaces/workspaces.repository.js";
import { createPostgresBusinessesRepository } from "../businesses/businesses.repository.js";
import { createPostgresInvoicesRepository } from "../invoices/invoices.repository.js";
import { createPostgresFinancialOperationsRepository } from "./financial-operations.repository.js";
import { createPostgresReconciliationRepository } from "../reconciliation/reconciliation.repository.js";
import { createPostgresExceptionsRepository } from "../exceptions/exceptions.repository.js";

const url = process.env.DATABASE_URL;
const describeDb = url ? describe : describe.skip;

describeDb("financial operations PostgreSQL integration", () => {
  it("enforces allocation limits, idempotency, concurrency, reversals and business roles", async () => {
    if (!url) throw new Error("DATABASE_URL required");
    const db = createDatabase({ url, maxConnections: 8 });
    const suffix = randomUUID();
    const users: string[] = [];
    let workspaceId: string | undefined;
    let businessId: string | undefined;
    let foreignBusinessId: string | undefined;
    const repo = createPostgresFinancialOperationsRepository(db);
    try {
      for (const role of ["owner", "viewer", "admin"]) {
        const [u] = await db.sql`INSERT INTO users (email,password_hash,full_name) VALUES (${role + suffix + "@example.test"},'hash','Test User') RETURNING id`;
        users.push(u!.id);
      }
      const workspace = await createPostgresWorkspaceRepository(db).createForUser({ userId: users[0]!, name: "Finance " + suffix });
      workspaceId = workspace.id;
      await db.sql`INSERT INTO workspace_memberships (workspace_id,user_id,role) VALUES (${workspace.id},${users[1]!},'MEMBER'),(${workspace.id},${users[2]!},'ADMIN')`;
      const business = await createPostgresBusinessesRepository(db).createForWorkspace({ userId: users[0]!, workspaceId: workspace.id, name: "Client " + suffix });
      businessId = business!.id;
      await db.sql`INSERT INTO business_memberships (business_id,user_id,role) VALUES (${business!.id},${users[1]!},'VIEWER')`;
      const foreignBusiness = await createPostgresBusinessesRepository(db).createForWorkspace({ userId: users[0]!, workspaceId: workspace.id, name: "Foreign Client " + suffix });
      foreignBusinessId = foreignBusiness!.id;
      // These rows are inserted directly at repository level, not uploaded through the file-storage service.
      // Use an explicit non-file marker so recovery checks do not expect an original upload for test fixtures.
      const foreignAccount = await createPostgresBusinessesRepository(db).createPaymentAccount({ businessId:foreignBusiness!.id,userId:users[0]!,accountType:"PAYBILL",accountIdentifier:"F-"+suffix });
      const [foreignBatch] = await db.sql`INSERT INTO import_batches (business_id,payment_account_id,uploaded_by,import_type,original_filename,storage_key,file_hash,file_size_bytes,source_headers,status,total_rows,accepted_rows) VALUES (${foreignBusiness!.id},${foreignAccount!.id},${users[0]!},'MPESA_TRANSACTIONS','foreign.csv',${"db-fixture://financial-operations/foreign-"+suffix+".csv"},${(suffix+"f").replaceAll("-","").padEnd(64,"c").slice(0,64)},100,'[]'::jsonb,'COMPLETED',1,1) RETURNING id`;
      const [foreignRow] = await db.sql`INSERT INTO import_rows (business_id,import_batch_id,row_number,raw_data,status,normalized_data) VALUES (${foreignBusiness!.id},${foreignBatch!.id},2,'{}'::jsonb,'IMPORTED','{}'::jsonb) RETURNING id`;
      const [foreignTx] = await db.sql`INSERT INTO transactions (business_id,payment_account_id,import_row_id,receipt_code,transaction_type,direction,amount_minor,currency,transaction_at,source_fingerprint) VALUES (${foreignBusiness!.id},${foreignAccount!.id},${foreignRow!.id},${"FOREIGN-"+suffix},'PAYMENT','CREDIT',5000,'KES',now(),${suffix+"-foreign"}) RETURNING id`;
      const account = await createPostgresBusinessesRepository(db).createPaymentAccount({ businessId: business!.id,userId:users[0]!,accountType:"PAYBILL",accountIdentifier:"P-"+suffix });
      const [batch] = await db.sql`INSERT INTO import_batches (business_id,payment_account_id,uploaded_by,import_type,original_filename,storage_key,file_hash,file_size_bytes,source_headers,status,total_rows,accepted_rows) VALUES (${business!.id},${account!.id},${users[0]!},'MPESA_TRANSACTIONS','s.csv',${"db-fixture://financial-operations/"+suffix+".csv"},${suffix.replaceAll("-","").padEnd(64,"a").slice(0,64)},100,'[]'::jsonb,'COMPLETED',1,1) RETURNING id`;
      const [row] = await db.sql`INSERT INTO import_rows (business_id,import_batch_id,row_number,raw_data,status,normalized_data) VALUES (${business!.id},${batch!.id},2,'{}'::jsonb,'IMPORTED','{}'::jsonb) RETURNING id`;
      const [tx] = await db.sql`INSERT INTO transactions (business_id,payment_account_id,import_row_id,receipt_code,transaction_type,direction,amount_minor,currency,transaction_at,source_fingerprint) VALUES (${business!.id},${account!.id},${row!.id},${'PAY-' + suffix},'PAYMENT','CREDIT',10000,'KES',now(),${suffix}) RETURNING id`;
      const invoice = await createPostgresInvoicesRepository(db).createForBusiness({ businessId:business!.id,userId:users[0]!,invoiceNumber:"INV-"+suffix,amountDueMinor:"8000",issueDate:"2026-11-01" });
      const [draftInvoice] = await db.sql`
        INSERT INTO invoices (
          business_id,invoice_number,amount_due_minor,currency,issue_date,description,status
        ) VALUES (
          ${business!.id},${"DRAFT-"+suffix},4500,'KES','2026-11-01',
          'Recurring invoice draft','DRAFT'
        ) RETURNING id
      `;
      await expect(repo.createManualAllocation({
        businessId:business!.id,userId:users[0]!,transactionId:tx!.id,
        invoiceId:draftInvoice!.id,amountMinor:"1000",idempotencyKey:"draft-alloc-"+suffix,
      })).rejects.toBeInstanceOf(ConflictError);
      const input = { businessId:business!.id,userId:users[0]!,transactionId:tx!.id,invoiceId:invoice!.id,amountMinor:"6000",idempotencyKey:"alloc-"+suffix };
      const invoiceB = await createPostgresInvoicesRepository(db).createForBusiness({ businessId:business!.id,userId:users[0]!,invoiceNumber:"INV-B-"+suffix,amountDueMinor:"2000",issueDate:"2026-11-01" });
      const [unpaidCaseForManual] = await db.sql`INSERT INTO exceptions (business_id,invoice_id,exception_type,status,priority,description) VALUES (${business!.id},${invoiceB!.id},'UNPAID_INVOICE','OPEN','LOW','Invoice has not received a confirmed allocation.') RETURNING id`;
      const [batch2] = await db.sql`INSERT INTO import_batches (business_id,payment_account_id,uploaded_by,import_type,original_filename,storage_key,file_hash,file_size_bytes,source_headers,status,total_rows,accepted_rows) VALUES (${business!.id},${account!.id},${users[0]!},'MPESA_TRANSACTIONS','s2.csv',${"db-fixture://financial-operations/"+suffix+"-2.csv"},${(suffix+"2").replaceAll("-","").padEnd(64,"b").slice(0,64)},100,'[]'::jsonb,'COMPLETED',1,1) RETURNING id`;
      const [row2] = await db.sql`INSERT INTO import_rows (business_id,import_batch_id,row_number,raw_data,status,normalized_data) VALUES (${business!.id},${batch2!.id},2,'{}'::jsonb,'IMPORTED','{}'::jsonb) RETURNING id`;
      const [tx2] = await db.sql`INSERT INTO transactions (business_id,payment_account_id,import_row_id,receipt_code,transaction_type,direction,amount_minor,currency,transaction_at,source_fingerprint) VALUES (${business!.id},${account!.id},${row2!.id},${"PAY-SECOND-"+suffix},'PAYMENT','CREDIT',1000,'KES',now(),${suffix+"-second"}) RETURNING id`;
      const first = await repo.createManualAllocation({...input,userId:users[2]!});
      const replay = await repo.createManualAllocation(input);
      expect(replay?.allocation.id).toBe(first?.allocation.id);
      const secondPayment = await repo.createManualAllocation({businessId:business!.id,userId:users[0]!,transactionId:tx2!.id,invoiceId:invoice!.id,amountMinor:"500",idempotencyKey:"second-payment-"+suffix});
      const splitPart = await repo.createManualAllocation({businessId:business!.id,userId:users[0]!,transactionId:tx!.id,invoiceId:invoiceB!.id,amountMinor:"2000",idempotencyKey:"split-part-"+suffix});
      expect(secondPayment?.allocation.amountMinor).toBe("500");
      expect(splitPart?.allocation.amountMinor).toBe("2000");
      const [manualUnpaidCaseState] = await db.sql`SELECT status FROM exceptions WHERE business_id=${business!.id} AND id=${unpaidCaseForManual!.id}`;
      expect(manualUnpaidCaseState!.status).toBe("RESOLVED");
      const invoiceC = await createPostgresInvoicesRepository(db).createForBusiness({ businessId:business!.id,userId:users[0]!,invoiceNumber:"INV-C-"+suffix,amountDueMinor:"1000",issueDate:"2026-11-01" });
      const [unpaidCaseForProposal] = await db.sql`INSERT INTO exceptions (business_id,invoice_id,exception_type,status,priority,description) VALUES (${business!.id},${invoiceC!.id},'UNPAID_INVOICE','OPEN','LOW','Invoice has not received a confirmed allocation.') RETURNING id`;
      const [run] = await db.sql`INSERT INTO reconciliation_runs (business_id,initiated_by,status,idempotency_key,rules_version,transaction_count,invoice_count,matched_count,suggested_count,unmatched_count,started_at,completed_at) VALUES (${business!.id},${users[0]!},'COMPLETED',${"proposal-overpayment-run-"+suffix},'v1',1,1,0,1,0,now(),now()) RETURNING id`;
      const [proposal] = await db.sql`INSERT INTO match_proposals (business_id,reconciliation_run_id,transaction_id,invoice_id,proposed_amount_minor,match_rule,confidence,explanation,status) VALUES (${business!.id},${run!.id},${tx2!.id},${invoiceC!.id},400,'EXACT_RECEIPT_CODE','HIGH','{}'::jsonb,'SUGGESTED') RETURNING id`;
      const accepted = await repo.acceptProposal({businessId:business!.id,runId:run!.id,proposalId:proposal!.id,userId:users[0]!,idempotencyKey:"proposal-accept-"+suffix});
      expect(accepted?.allocation).toMatchObject({transactionId:tx2!.id,invoiceId:invoiceC!.id,amountMinor:"400",source:"RECONCILIATION"});
      const acceptedReplay = await repo.acceptProposal({businessId:business!.id,runId:run!.id,proposalId:proposal!.id,userId:users[0]!,idempotencyKey:"proposal-accept-"+suffix});
      expect(acceptedReplay?.allocation.id).toBe(accepted?.allocation.id);
      const [proposalState] = await db.sql`SELECT status FROM match_proposals WHERE business_id=${business!.id} AND id=${proposal!.id}`;
      expect(proposalState!.status).toBe("MANUALLY_ACCEPTED");
      const [proposalPartialCase] = await db.sql`SELECT COUNT(*)::int AS count FROM exceptions WHERE business_id=${business!.id} AND invoice_id=${invoiceC!.id} AND exception_type='PARTIAL_PAYMENT' AND status IN ('OPEN','IN_REVIEW')`;
      expect(proposalPartialCase!.count).toBe(1);
      const [unpaidProposalCaseState] = await db.sql`SELECT status FROM exceptions WHERE business_id=${business!.id} AND id=${unpaidCaseForProposal!.id}`;
      expect(unpaidProposalCaseState!.status).toBe("RESOLVED");
      const proposalInvoiceReversal = await repo.reverseAllocation({businessId:business!.id,userId:users[0]!,allocationId:accepted!.allocation.id,amountMinor:"400",reason:"Undo the proposal allocation for review",idempotencyKey:"proposal-invoice-reversal-"+suffix});
      expect(proposalInvoiceReversal?.reversal.amountMinor).toBe("400");
      const [unpaidAfterProposalReversal] = await db.sql`SELECT COUNT(*)::int AS count FROM exceptions WHERE business_id=${business!.id} AND invoice_id=${invoiceC!.id} AND exception_type='UNPAID_INVOICE' AND status IN ('OPEN','IN_REVIEW')`;
      const [partialAfterProposalReversal] = await db.sql`SELECT COUNT(*)::int AS count FROM exceptions WHERE business_id=${business!.id} AND invoice_id=${invoiceC!.id} AND exception_type='PARTIAL_PAYMENT' AND status IN ('OPEN','IN_REVIEW')`;
      expect(unpaidAfterProposalReversal!.count).toBe(1);
      expect(partialAfterProposalReversal!.count).toBe(0);
      const concurrentSameKeyInput = {businessId:business!.id,userId:users[0]!,transactionId:tx2!.id,invoiceId:invoiceC!.id,amountMinor:"100",idempotencyKey:"same-key-concurrent-"+suffix};
      const sameKeyAllocations = await Promise.all([repo.createManualAllocation(concurrentSameKeyInput),repo.createManualAllocation(concurrentSameKeyInput)]);
      expect(sameKeyAllocations[0]?.allocation.id).toBe(sameKeyAllocations[1]?.allocation.id);
      await expect(repo.createManualAllocation({...input,amountMinor:"5000"})).rejects.toBeInstanceOf(ConflictError);
      const races = await Promise.allSettled([
        repo.createManualAllocation({...input,amountMinor:"1000",idempotencyKey:"race-a-"+suffix}),
        repo.createManualAllocation({...input,amountMinor:"1000",idempotencyKey:"race-b-"+suffix}),
      ]);
      expect(races.filter(x=>x.status==="fulfilled")).toHaveLength(1);
      expect(races.filter(x=>x.status==="rejected")).toHaveLength(1);
      const [partialCase] = await db.sql`SELECT COUNT(*)::int AS count FROM exceptions WHERE business_id=${business!.id} AND invoice_id=${invoice!.id} AND exception_type='PARTIAL_PAYMENT' AND status IN ('OPEN','IN_REVIEW')`;
      expect(partialCase!.count).toBe(1);
      const reversal = await repo.reverseAllocation({businessId:business!.id,userId:users[0]!,allocationId:first!.allocation.id,amountMinor:"1000",reason:"Partial refund",idempotencyKey:"rev-"+suffix});
      const reversalReplay = await repo.reverseAllocation({businessId:business!.id,userId:users[0]!,allocationId:first!.allocation.id,amountMinor:"1000",reason:"Partial refund",idempotencyKey:"rev-"+suffix});
      expect(reversalReplay?.reversal.id).toBe(reversal?.reversal.id);
      await expect(repo.reverseAllocation({businessId:business!.id,userId:users[0]!,allocationId:first!.allocation.id,amountMinor:"6000",reason:"Too much",idempotencyKey:"rev-over-"+suffix})).rejects.toBeInstanceOf(ConflictError);
      const reversalRace = await Promise.allSettled([
        repo.reverseAllocation({businessId:business!.id,userId:users[0]!,allocationId:first!.allocation.id,amountMinor:"3000",reason:"Concurrent refund A",idempotencyKey:"rev-race-a-"+suffix}),
        repo.reverseAllocation({businessId:business!.id,userId:users[0]!,allocationId:first!.allocation.id,amountMinor:"3000",reason:"Concurrent refund B",idempotencyKey:"rev-race-b-"+suffix}),
      ]);
      expect(reversalRace.filter(x=>x.status==="fulfilled")).toHaveLength(1);
      expect(reversalRace.filter(x=>x.status==="rejected")).toHaveLength(1);
      const finalReversalInput = {businessId:business!.id,userId:users[0]!,allocationId:first!.allocation.id,amountMinor:"2000",reason:"Close remaining allocation",idempotencyKey:"rev-final-"+suffix};
      const [finalReversal,finalReversalReplay] = await Promise.all([repo.reverseAllocation(finalReversalInput),repo.reverseAllocation(finalReversalInput)]);
      expect(finalReversal?.reversal.amountMinor).toBe("2000");
      expect(finalReversalReplay?.reversal.id).toBe(finalReversal?.reversal.id);
      const [reversalRow] = await db.sql`INSERT INTO import_rows (business_id,import_batch_id,row_number,raw_data,status,normalized_data) VALUES (${business!.id},${batch!.id},4,'{}'::jsonb,'IMPORTED','{}'::jsonb) RETURNING id`;
      const [reversalTx] = await db.sql`INSERT INTO transactions (business_id,payment_account_id,import_row_id,receipt_code,transaction_type,direction,amount_minor,currency,transaction_at,source_fingerprint) VALUES (${business!.id},${account!.id},${reversalRow!.id},${"REV-"+suffix},'REVERSAL','DEBIT',1000,'KES',now(),${suffix+"-reversal"}) RETURNING id`;
      const link = await repo.linkTransactionReversal({businessId:business!.id,userId:users[0]!,transactionId:reversalTx!.id,originalTransactionId:tx!.id});
      expect(link).toMatchObject({transactionId:reversalTx!.id,originalTransactionId:tx!.id,linked:true});
      const repeatedLink = await repo.linkTransactionReversal({businessId:business!.id,userId:users[0]!,transactionId:reversalTx!.id,originalTransactionId:tx!.id});
      expect(repeatedLink).toEqual(link);
      const [cleanOriginalRow] = await db.sql`INSERT INTO import_rows (business_id,import_batch_id,row_number,raw_data,status,normalized_data) VALUES (${business!.id},${batch!.id},10,'{}'::jsonb,'IMPORTED','{}'::jsonb) RETURNING id`;
      const [cleanOriginal] = await db.sql`INSERT INTO transactions (business_id,payment_account_id,import_row_id,receipt_code,transaction_type,direction,amount_minor,currency,transaction_at,source_fingerprint) VALUES (${business!.id},${account!.id},${cleanOriginalRow!.id},${"REV-CLEAN-ORIG-"+suffix},'PAYMENT','CREDIT',2000,'KES',now(),${suffix+"-clean-original"}) RETURNING id`;
      const [cleanReversalRow] = await db.sql`INSERT INTO import_rows (business_id,import_batch_id,row_number,raw_data,status,normalized_data) VALUES (${business!.id},${batch!.id},11,'{}'::jsonb,'IMPORTED','{}'::jsonb) RETURNING id`;
      const [cleanReversal] = await db.sql`INSERT INTO transactions (business_id,payment_account_id,import_row_id,receipt_code,transaction_type,direction,amount_minor,currency,transaction_at,source_fingerprint) VALUES (${business!.id},${account!.id},${cleanReversalRow!.id},${"REV-CLEAN-"+suffix},'REVERSAL','DEBIT',2000,'KES',now(),${suffix+"-clean-reversal"}) RETURNING id`;
      const [staleReviewCase] = await db.sql`INSERT INTO exceptions (business_id,transaction_id,exception_type,status,priority,description) VALUES (${business!.id},${cleanOriginal!.id},'REVERSAL_REVIEW','OPEN','MEDIUM','An unlinked reversal needs review.') RETURNING id`;
      await repo.linkTransactionReversal({businessId:business!.id,userId:users[0]!,transactionId:cleanReversal!.id,originalTransactionId:cleanOriginal!.id});
      const [resolvedReviewCase] = await db.sql`SELECT status,resolution_note FROM exceptions WHERE business_id=${business!.id} AND id=${staleReviewCase!.id}`;
      expect(resolvedReviewCase).toMatchObject({status:"RESOLVED",resolution_note:expect.stringContaining("No effective invoice allocations")});
      const [reviewCase] = await db.sql`SELECT id FROM exceptions WHERE business_id=${business!.id} AND transaction_id=${tx!.id} AND exception_type='REVERSAL_REVIEW' AND status IN ('OPEN','IN_REVIEW')`;
      expect(reviewCase).toBeDefined();
      const reconciliationInput = await createPostgresReconciliationRepository(db).loadInput({businessId:business!.id,userId:users[0]!});
      expect(reconciliationInput?.transactions.some(item=>item.id===tx!.id)).toBe(false);
      expect(reconciliationInput?.transactions.some(item=>item.id===reversalTx!.id)).toBe(false);
      const [excessRow] = await db.sql`INSERT INTO import_rows (business_id,import_batch_id,row_number,raw_data,status,normalized_data) VALUES (${business!.id},${batch!.id},5,'{}'::jsonb,'IMPORTED','{}'::jsonb) RETURNING id`;
      const [excessTx] = await db.sql`INSERT INTO transactions (business_id,payment_account_id,import_row_id,receipt_code,transaction_type,direction,amount_minor,currency,transaction_at,source_fingerprint) VALUES (${business!.id},${account!.id},${excessRow!.id},${"REV-EXCESS-"+suffix},'REFUND','DEBIT',9500,'KES',now(),${suffix+"-reversal-excess"}) RETURNING id`;
      await expect(repo.linkTransactionReversal({businessId:business!.id,userId:users[0]!,transactionId:excessTx!.id,originalTransactionId:tx!.id})).rejects.toBeInstanceOf(ConflictError);
      await expect(repo.linkTransactionReversal({businessId:business!.id,userId:users[0]!,transactionId:reversalTx!.id,originalTransactionId:foreignTx!.id})).resolves.toBeNull();
      const [wrongDirectionRow] = await db.sql`INSERT INTO import_rows (business_id,import_batch_id,row_number,raw_data,status,normalized_data) VALUES (${business!.id},${batch!.id},6,'{}'::jsonb,'IMPORTED','{}'::jsonb) RETURNING id`;
      const [wrongDirectionTx] = await db.sql`INSERT INTO transactions (business_id,payment_account_id,import_row_id,receipt_code,transaction_type,direction,amount_minor,currency,transaction_at,source_fingerprint) VALUES (${business!.id},${account!.id},${wrongDirectionRow!.id},${"BAD-DIR-"+suffix},'REVERSAL','CREDIT',1000,'KES',now(),${suffix+"-bad-direction"}) RETURNING id`;
      await expect(repo.linkTransactionReversal({businessId:business!.id,userId:users[0]!,transactionId:wrongDirectionTx!.id,originalTransactionId:tx!.id})).rejects.toBeInstanceOf(ConflictError);
      const [wrongOriginalRow] = await db.sql`INSERT INTO import_rows (business_id,import_batch_id,row_number,raw_data,status,normalized_data) VALUES (${business!.id},${batch!.id},7,'{}'::jsonb,'IMPORTED','{}'::jsonb) RETURNING id`;
      const [wrongOriginal] = await db.sql`INSERT INTO transactions (business_id,payment_account_id,import_row_id,receipt_code,transaction_type,direction,amount_minor,currency,transaction_at,source_fingerprint) VALUES (${business!.id},${account!.id},${wrongOriginalRow!.id},${"BAD-ORIG-"+suffix},'PAYMENT','DEBIT',1000,'KES',now(),${suffix+"-bad-original"}) RETURNING id`;
      const [wrongOriginalReversalRow] = await db.sql`INSERT INTO import_rows (business_id,import_batch_id,row_number,raw_data,status,normalized_data) VALUES (${business!.id},${batch!.id},9,'{}'::jsonb,'IMPORTED','{}'::jsonb) RETURNING id`;
      const [wrongOriginalReversal] = await db.sql`INSERT INTO transactions (business_id,payment_account_id,import_row_id,receipt_code,transaction_type,direction,amount_minor,currency,transaction_at,source_fingerprint) VALUES (${business!.id},${account!.id},${wrongOriginalReversalRow!.id},${"BAD-ORIG-REV-"+suffix},'REVERSAL','DEBIT',1000,'KES',now(),${suffix+"-bad-original-reversal"}) RETURNING id`;
      await expect(repo.linkTransactionReversal({businessId:business!.id,userId:users[0]!,transactionId:wrongOriginalReversal!.id,originalTransactionId:wrongOriginal!.id})).rejects.toBeInstanceOf(ConflictError);

      const proposalInvoice = await createPostgresInvoicesRepository(db).createForBusiness({businessId:business!.id,userId:users[0]!,invoiceNumber:"INV-PROPOSAL-"+suffix,amountDueMinor:"10000",issueDate:"2026-11-01"});
      const [proposalRow] = await db.sql`INSERT INTO import_rows (business_id,import_batch_id,row_number,raw_data,status,normalized_data) VALUES (${business!.id},${batch!.id},8,'{}'::jsonb,'IMPORTED','{}'::jsonb) RETURNING id`;
      const [proposalTx] = await db.sql`INSERT INTO transactions (business_id,payment_account_id,import_row_id,receipt_code,transaction_type,direction,amount_minor,currency,transaction_at,source_fingerprint) VALUES (${business!.id},${account!.id},${proposalRow!.id},${"PAY-OVER-"+suffix},'PAYMENT','CREDIT',12000,'KES',now(),${suffix+"-proposal-overpayment"}) RETURNING id`;
      const [proposalRun] = await db.sql`INSERT INTO reconciliation_runs (business_id,initiated_by,status,idempotency_key,rules_version,transaction_count,invoice_count,started_at,completed_at) VALUES (${business!.id},${users[0]!},'COMPLETED',${"proposal-run-"+suffix+"-"+Date.now()},'v1',1,1,now(),now()) RETURNING id`;
      const [overpaymentProposal] = await db.sql`INSERT INTO match_proposals (business_id,reconciliation_run_id,transaction_id,invoice_id,proposed_amount_minor,match_rule,confidence,explanation,status) VALUES (${business!.id},${proposalRun!.id},${proposalTx!.id},${proposalInvoice!.id},10000,'EXACT_REFERENCE','MEDIUM','{"overpayment":true}'::jsonb,'SUGGESTED') RETURNING id`;
      const [overpaymentCase] = await db.sql`INSERT INTO exceptions (business_id,transaction_id,invoice_id,exception_type,status,priority,description) VALUES (${business!.id},${proposalTx!.id},${proposalInvoice!.id},'OVERPAYMENT','OPEN','HIGH','2000 minor units remain unallocated.') RETURNING id`;
      const acceptInput = {businessId:business!.id,userId:users[0]!,runId:proposalRun!.id,proposalId:overpaymentProposal!.id,idempotencyKey:"accept-"+suffix};
      const acceptedProposalResults = await Promise.all([repo.acceptProposal(acceptInput),repo.acceptProposal(acceptInput)]);
      expect(acceptedProposalResults[0]?.allocation.id).toBe(acceptedProposalResults[1]?.allocation.id);
      expect(acceptedProposalResults[0]?.allocation).toMatchObject({transactionId:proposalTx!.id,invoiceId:proposalInvoice!.id,amountMinor:"10000",allocationType:"AUTOMATIC",source:"RECONCILIATION"});
      const [proposalStatus] = await db.sql`SELECT status FROM match_proposals WHERE business_id=${business!.id} AND id=${overpaymentProposal!.id}`;
      expect(proposalStatus!.status).toBe("MANUALLY_ACCEPTED");
      const [remainingOverpayment] = await db.sql`SELECT (t.amount_minor-COALESCE(SUM(a.amount_minor),0))::text AS amount FROM transactions t LEFT JOIN allocations a ON a.business_id=t.business_id AND a.transaction_id=t.id WHERE t.business_id=${business!.id} AND t.id=${proposalTx!.id} GROUP BY t.id`;
      expect(remainingOverpayment!.amount).toBe("2000");
      const [caseAfterAllocation] = await db.sql`SELECT status FROM exceptions WHERE business_id=${business!.id} AND id=${overpaymentCase!.id}`;
      expect(caseAfterAllocation!.status).toBe("OPEN");
      const resolvedOverpayment = await createPostgresExceptionsRepository(db).resolve({businessId:business!.id,exceptionId:overpaymentCase!.id,userId:users[2]!,note:"Excess retained as unallocated customer funds pending instructions.",status:"RESOLVED"});
      expect(resolvedOverpayment).toMatchObject({status:"RESOLVED",resolvedBy:users[2]!});
      const reopenedReversal = await repo.reverseAllocation({businessId:business!.id,userId:users[0]!,allocationId:acceptedProposalResults[0]!.allocation.id,amountMinor:"1000",reason:"Restore excess for customer review",idempotencyKey:"reopen-overpayment-"+suffix});
      expect(reopenedReversal?.reversal.amountMinor).toBe("1000");
      const [reopenedCase] = await db.sql`SELECT id,status FROM exceptions WHERE business_id=${business!.id} AND transaction_id=${proposalTx!.id} AND exception_type='OVERPAYMENT' AND status IN ('OPEN','IN_REVIEW')`;
      expect(reopenedCase?.status).toBe("OPEN");
      const excessInvoice = await createPostgresInvoicesRepository(db).createForBusiness({businessId:business!.id,userId:users[0]!,invoiceNumber:"INV-EXCESS-"+suffix,amountDueMinor:"5000",issueDate:"2026-11-01"});
      await repo.createManualAllocation({businessId:business!.id,userId:users[0]!,transactionId:proposalTx!.id,invoiceId:excessInvoice!.id,amountMinor:"3000",idempotencyKey:"allocate-excess-"+suffix});
      const [closedOverpayment] = await db.sql`SELECT COUNT(*)::int AS count FROM exceptions WHERE business_id=${business!.id} AND transaction_id=${proposalTx!.id} AND exception_type='OVERPAYMENT' AND status IN ('OPEN','IN_REVIEW')`;
      expect(closedOverpayment!.count).toBe(0);

      const [rejectedProposal] = await db.sql`INSERT INTO match_proposals (business_id,reconciliation_run_id,transaction_id,invoice_id,proposed_amount_minor,match_rule,confidence,explanation,status) VALUES (${business!.id},${proposalRun!.id},${tx2!.id},${invoiceB!.id},500,'COMBINED_EVIDENCE','MEDIUM','{}'::jsonb,'SUGGESTED') RETURNING id`;
      const rejected = await repo.rejectProposal({businessId:business!.id,userId:users[0]!,runId:proposalRun!.id,proposalId:rejectedProposal!.id,reason:"The payer details do not agree."});
      expect(rejected).toMatchObject({proposalId:rejectedProposal!.id,status:"REJECTED"});
      await expect(repo.rejectProposal({businessId:business!.id,userId:users[0]!,runId:proposalRun!.id,proposalId:rejectedProposal!.id,reason:"The payer details do not agree."})).resolves.toEqual(rejected);
      await expect(repo.acceptProposal({businessId:business!.id,userId:users[0]!,runId:proposalRun!.id,proposalId:rejectedProposal!.id,idempotencyKey:"accept-rejected-"+suffix})).rejects.toBeInstanceOf(ConflictError);
      const [staleProposal] = await db.sql`INSERT INTO match_proposals (business_id,reconciliation_run_id,transaction_id,invoice_id,proposed_amount_minor,match_rule,confidence,explanation,status) VALUES (${business!.id},${proposalRun!.id},${proposalTx!.id},${invoiceB!.id},500,'COMBINED_EVIDENCE','MEDIUM','{}'::jsonb,'SUGGESTED') RETURNING id`;
      await expect(repo.acceptProposal({businessId:business!.id,userId:users[0]!,runId:proposalRun!.id,proposalId:staleProposal!.id,idempotencyKey:"accept-stale-"+suffix})).rejects.toBeInstanceOf(ConflictError);
      const [staleStatus] = await db.sql`SELECT status FROM match_proposals WHERE business_id=${business!.id} AND id=${staleProposal!.id}`;
      expect(staleStatus!.status).toBe("SUGGESTED");
      await expect(repo.acceptProposal({...acceptInput,userId:users[1]!,idempotencyKey:"viewer-accept-"+suffix})).resolves.toBeNull();

      const denied = await repo.createManualAllocation({...input,userId:users[1]!,idempotencyKey:"viewer-"+suffix});
      expect(denied).toBeNull();
      const [audit] = await db.sql`SELECT COUNT(*)::int AS count FROM audit_events WHERE business_id=${business!.id} AND action IN ('ALLOCATION_CREATED','ALLOCATION_REVERSED')`;
      expect(audit!.count).toBe(11);
    } finally {
      if (businessId) {
        await db.sql`DELETE FROM exceptions WHERE business_id=${businessId}`;
        await db.sql`DELETE FROM allocation_reversals WHERE business_id=${businessId}`;
        await db.sql`DELETE FROM allocations WHERE business_id=${businessId}`;
        await db.sql`DELETE FROM match_proposals WHERE business_id=${businessId}`;
        await db.sql`DELETE FROM reconciliation_runs WHERE business_id=${businessId}`;
        await db.sql`DELETE FROM allocations WHERE business_id=${businessId}`;
        await db.sql`DELETE FROM audit_events WHERE business_id=${businessId}`;
        await db.sql`DELETE FROM invoices WHERE business_id=${businessId}`;
        await db.sql`DELETE FROM transactions WHERE business_id=${businessId}`;
        await db.sql`DELETE FROM import_rows WHERE business_id=${businessId}`;
        await db.sql`DELETE FROM import_batches WHERE business_id=${businessId}`;
        await db.sql`DELETE FROM payment_accounts WHERE business_id=${businessId}`;
        await db.sql`DELETE FROM businesses WHERE id=${businessId}`;
      }
      if (foreignBusinessId) {
        await db.sql`DELETE FROM audit_events WHERE business_id=${foreignBusinessId}`;
        await db.sql`DELETE FROM transactions WHERE business_id=${foreignBusinessId}`;
        await db.sql`DELETE FROM import_rows WHERE business_id=${foreignBusinessId}`;
        await db.sql`DELETE FROM import_batches WHERE business_id=${foreignBusinessId}`;
        await db.sql`DELETE FROM payment_accounts WHERE business_id=${foreignBusinessId}`;
        await db.sql`DELETE FROM businesses WHERE id=${foreignBusinessId}`;
      }
      if (workspaceId) await db.sql`DELETE FROM workspaces WHERE id=${workspaceId}`;
      for (const id of users) await db.sql`DELETE FROM users WHERE id=${id}`;
      await db.close();
    }
  });
});
