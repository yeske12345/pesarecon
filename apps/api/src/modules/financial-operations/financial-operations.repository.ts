import { createHash } from "node:crypto";
import type { DatabaseClient, SqlExecutor } from "@ujumu/database";
import { ConflictError, ValidationError, formatMoneyMinorUnits } from "@ujumu/shared";

export interface ManualAllocationInput { businessId: string; userId: string; transactionId: string; invoiceId: string; amountMinor: string; idempotencyKey: string; }
export interface AcceptProposalInput { businessId: string; userId: string; runId: string; proposalId: string; amountMinor?: string; idempotencyKey: string; }
export interface RejectProposalInput { businessId: string; userId: string; runId: string; proposalId: string; reason: string; }
export interface LinkTransactionReversalInput { businessId: string; userId: string; transactionId: string; originalTransactionId: string; }
export interface ReverseAllocationInput { businessId: string; userId: string; allocationId: string; amountMinor: string; reason: string; idempotencyKey: string; }
export interface AllocationRecord { id: string; businessId: string; transactionId: string; invoiceId: string; amountMinor: string; allocationType: string; source: string; createdBy: string | null; createdAt: string; }
export interface AllocationReversalRecord { id: string; allocationId: string; amountMinor: string; reason: string; reversedBy: string; createdAt: string; }
export interface BulkAcceptProposalsInput { businessId: string; userId: string; runId: string; proposalIds: string[]; idempotencyKey: string; }
export interface BulkProposalOutcome { proposalId: string; status: "SUCCEEDED" | "SKIPPED" | "FAILED"; message: string; allocation?: AllocationRecord; }
export interface BulkAcceptProposalsResult { operationId: string; outcomes: BulkProposalOutcome[]; succeeded: number; failed: number; replayed: boolean; }
export interface FinancialOperationsRepository {
  createManualAllocation(input: ManualAllocationInput): Promise<{ allocation: AllocationRecord } | null>;
  acceptProposal(input: AcceptProposalInput): Promise<{ allocation: AllocationRecord } | null>;
  rejectProposal(input: RejectProposalInput): Promise<{ proposalId: string; status: "REJECTED" } | null>;
  reverseAllocation(input: ReverseAllocationInput): Promise<{ reversal: AllocationReversalRecord } | null>;
  linkTransactionReversal(input: LinkTransactionReversalInput): Promise<{ transactionId: string; originalTransactionId: string; linked: true } | null>;
  acceptProposalsBulk(input: BulkAcceptProposalsInput): Promise<BulkAcceptProposalsResult | null>;
}
type AnyRow = Record<string, unknown>;
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const uniqueViolation = (e: unknown) => typeof e === "object" && e !== null && "code" in e && (e as {code?: unknown}).code === "23505";
function positive(value: string): bigint {
  if (!/^[1-9]\d{0,17}$/.test(value)) throw new ValidationError("Amount must be a positive integer number of minor units.");
  return BigInt(value);
}
function allocation(row: AnyRow): AllocationRecord {
  return { id: String(row.id), businessId: String(row.businessId), transactionId: String(row.transactionId), invoiceId: String(row.invoiceId), amountMinor: String(row.amountMinor), allocationType: String(row.allocationType), source: String(row.source), createdBy: row.createdBy == null ? null : String(row.createdBy), createdAt: new Date(row.createdAt as Date | string).toISOString() };
}
function reversal(row: AnyRow): AllocationReversalRecord {
  return { id: String(row.id), allocationId: String(row.allocationId), amountMinor: String(row.amountMinor), reason: String(row.reason), reversedBy: String(row.reversedBy), createdAt: new Date(row.createdAt as Date | string).toISOString() };
}
const allocationSelect = "id, business_id AS \"businessId\", transaction_id AS \"transactionId\", invoice_id AS \"invoiceId\", amount_minor::text AS \"amountMinor\", allocation_type AS \"allocationType\", source, created_by AS \"createdBy\", created_at AS \"createdAt\", request_fingerprint AS \"requestFingerprint\"";
const reversalSelect = "id, allocation_id AS \"allocationId\", amount_minor::text AS \"amountMinor\", reason, reversed_by AS \"reversedBy\", created_at AS \"createdAt\", request_fingerprint AS \"requestFingerprint\"";

export function createPostgresFinancialOperationsRepository(database: DatabaseClient): FinancialOperationsRepository {
  const { sql } = database;
  async function canManage(tx: SqlExecutor, businessId: string, userId: string): Promise<boolean> {
    const rows = await tx.unsafe<{allowed: boolean}[]>(
      "SELECT true AS allowed FROM businesses b INNER JOIN workspace_memberships wm ON wm.workspace_id=b.workspace_id AND wm.user_id=$1 LEFT JOIN business_memberships bm ON bm.business_id=b.id AND bm.user_id=$1 WHERE b.id=$2 AND b.is_active=true AND (wm.role IN ('OWNER','ADMIN') OR bm.role IN ('BUSINESS_ADMIN','ACCOUNTANT')) LIMIT 1",
      [userId, businessId]
    );
    return Boolean(rows[0]);
  }
  async function findAllocation(businessId: string, key: string, fp: string) {
    const rows = await sql.unsafe<AnyRow[]>("SELECT " + allocationSelect + " FROM allocations WHERE business_id=$1 AND idempotency_key=$2 LIMIT 1", [businessId,key]);
    const row = rows[0];
    if (!row) return null;
    if (row.requestFingerprint !== fp) throw new ConflictError("This idempotency key was already used for a different allocation request.");
    return { allocation: allocation(row) };
  }
  async function syncOverpaymentCase(tx: SqlExecutor, input: {businessId:string;transactionId:string;userId:string;createIfMissing:boolean}) {
    const transactions = await tx.unsafe<{amountMinor:string;reversedMinor:string}[]>("SELECT t.amount_minor::text AS \"amountMinor\",COALESCE((SELECT SUM(r.amount_minor) FROM transactions r WHERE r.business_id=t.business_id AND r.reversal_of_transaction_id=t.id),0)::text AS \"reversedMinor\" FROM transactions t WHERE t.business_id=$1 AND t.id=$2",[input.businessId,input.transactionId]);
    const transaction = transactions[0];
    if (!transaction) return;
    const totals = await tx.unsafe<{effectiveMinor:string}[]>("SELECT COALESCE(SUM(GREATEST(a.amount_minor-COALESCE(r.reversed_minor,0),0)),0)::text AS \"effectiveMinor\" FROM allocations a LEFT JOIN LATERAL (SELECT COALESCE(SUM(ar.amount_minor),0)::bigint AS reversed_minor FROM allocation_reversals ar WHERE ar.business_id=a.business_id AND ar.allocation_id=a.id) r ON true WHERE a.business_id=$1 AND a.transaction_id=$2",[input.businessId,input.transactionId]);
    const remaining = BigInt(transaction.amountMinor)-BigInt(transaction.reversedMinor)-BigInt(totals[0]?.effectiveMinor ?? "0");
    const active = await tx.unsafe<{id:string}[]>("SELECT id FROM exceptions WHERE business_id=$1 AND transaction_id=$2 AND exception_type='OVERPAYMENT' AND status IN ('OPEN','IN_REVIEW') FOR UPDATE",[input.businessId,input.transactionId]);
    if (remaining > 0n && (input.createIfMissing || active.length > 0)) {
      const rows = await tx.unsafe<{id:string}[]>("INSERT INTO exceptions (business_id,transaction_id,exception_type,status,priority,description) VALUES ($1,$2,'OVERPAYMENT','OPEN','HIGH',$3) ON CONFLICT (business_id,transaction_id,exception_type) WHERE transaction_id IS NOT NULL AND status IN ('OPEN','IN_REVIEW') DO UPDATE SET priority='HIGH',description=EXCLUDED.description RETURNING id",[input.businessId,input.transactionId,"The payment has "+formatMoneyMinorUnits(remaining)+" remaining after confirmed allocations. Review whether the excess should remain unallocated or be applied to another verified invoice."]);
      if (input.createIfMissing && rows[0]) await tx.unsafe("INSERT INTO audit_events (business_id,actor_user_id,action,entity_type,entity_id,after_data) VALUES ($1,$2,'OVERPAYMENT_CASE_OPENED','EXCEPTION',$3,$4::jsonb)",[input.businessId,input.userId,rows[0].id,JSON.stringify({transactionId:input.transactionId,remainingMinor:remaining.toString()})]);
    } else if (remaining <= 0n && active[0]) {
      await tx.unsafe("UPDATE exceptions SET status='RESOLVED',resolution_note='No unallocated payment excess remains.',resolved_by=$3,resolved_at=now() WHERE business_id=$1 AND transaction_id=$2 AND exception_type='OVERPAYMENT' AND status IN ('OPEN','IN_REVIEW')",[input.businessId,input.transactionId,input.userId]);
      await tx.unsafe("INSERT INTO audit_events (business_id,actor_user_id,action,entity_type,entity_id,after_data) VALUES ($1,$2,'OVERPAYMENT_CASE_RESOLVED','EXCEPTION',$3,$4::jsonb)",[input.businessId,input.userId,active[0].id,JSON.stringify({transactionId:input.transactionId,remainingMinor:"0"})]);
    }
  }
  async function syncInvoicePaymentCase(tx: SqlExecutor, input: {businessId:string;invoiceId:string;userId:string;amountDueMinor:bigint;remainingOutstanding:bigint}) {
    const closeActive = async (type: "UNPAID_INVOICE" | "PARTIAL_PAYMENT", note: string) => {
      const closed = await tx.unsafe<{id:string}[]>(
        "UPDATE exceptions SET status='RESOLVED',resolution_note=$4,resolved_by=$3,resolved_at=now() WHERE business_id=$1 AND invoice_id=$2 AND exception_type=$5 AND status IN ('OPEN','IN_REVIEW') RETURNING id",
        [input.businessId,input.invoiceId,input.userId,note,type]
      );
      if (closed.length > 0) {
        await tx.unsafe(
          "INSERT INTO audit_events (business_id,actor_user_id,action,entity_type,entity_id,after_data) VALUES ($1,$2,'EXCEPTION_AUTO_RESOLVED','EXCEPTION',$3,$4::jsonb)",
          [input.businessId,input.userId,closed[0]!.id,JSON.stringify({reason:note,invoiceId:input.invoiceId,exceptionType:type})]
        );
      }
    };

    if (input.remainingOutstanding === input.amountDueMinor) {
      await closeActive("PARTIAL_PAYMENT","Invoice allocation was fully reversed.");
      await tx.unsafe(
        "INSERT INTO exceptions (business_id,invoice_id,exception_type,status,priority,description) VALUES ($1,$2,'UNPAID_INVOICE','OPEN','LOW',$3) ON CONFLICT (business_id,invoice_id,exception_type) WHERE invoice_id IS NOT NULL AND status IN ('OPEN','IN_REVIEW') DO UPDATE SET priority='LOW',description=EXCLUDED.description",
        [input.businessId,input.invoiceId,"The invoice has no effective allocations. Outstanding balance: "+formatMoneyMinorUnits(input.remainingOutstanding)+"."]
      );
      return;
    }

    await closeActive("UNPAID_INVOICE","Invoice received a confirmed allocation.");
    if (input.remainingOutstanding > 0n) {
      await tx.unsafe(
        "INSERT INTO exceptions (business_id,invoice_id,exception_type,status,priority,description) VALUES ($1,$2,'PARTIAL_PAYMENT','OPEN','MEDIUM',$3) ON CONFLICT (business_id,invoice_id,exception_type) WHERE invoice_id IS NOT NULL AND status IN ('OPEN','IN_REVIEW') DO UPDATE SET priority='MEDIUM',description=EXCLUDED.description",
        [input.businessId,input.invoiceId,"The invoice remains partially paid. Outstanding balance: "+formatMoneyMinorUnits(input.remainingOutstanding)+"."]
      );
      return;
    }
    await closeActive("PARTIAL_PAYMENT","Invoice became fully allocated.");
  }

  async function findReversal(businessId: string, key: string, fp: string) {
    const rows = await sql.unsafe<AnyRow[]>("SELECT " + reversalSelect + " FROM allocation_reversals WHERE business_id=$1 AND idempotency_key=$2 LIMIT 1", [businessId,key]);
    const row = rows[0];
    if (!row) return null;
    if (row.requestFingerprint !== fp) throw new ConflictError("This idempotency key was already used for a different reversal request.");
    return { reversal: reversal(row) };
  }

  const repository: FinancialOperationsRepository = {
    async createManualAllocation(input) {
      const amount = positive(input.amountMinor);
      const fp = hash({operation:"MANUAL_ALLOCATION",businessId:input.businessId,transactionId:input.transactionId,invoiceId:input.invoiceId,amountMinor:input.amountMinor});
      try {
        return await sql.begin(async (tx) => {
          if (!(await canManage(tx, input.businessId, input.userId))) return null;
          const prior = await tx.unsafe<AnyRow[]>("SELECT " + allocationSelect + " FROM allocations WHERE business_id=$1 AND idempotency_key=$2 LIMIT 1", [input.businessId,input.idempotencyKey]);
          if (prior[0]) {
            if (prior[0].requestFingerprint !== fp) throw new ConflictError("This idempotency key was already used for a different allocation request.");
            return { allocation: allocation(prior[0]) };
          }
          const transactions = await tx.unsafe<{id:string;amountMinor:string;eligible:boolean}[]>(
            "SELECT t.id,t.amount_minor::text AS \"amountMinor\",(t.transaction_type='PAYMENT' AND t.direction='CREDIT' AND t.reversal_of_transaction_id IS NULL AND NOT EXISTS (SELECT 1 FROM transactions r WHERE r.business_id=t.business_id AND r.reversal_of_transaction_id=t.id)) AS eligible FROM transactions t WHERE t.business_id=$1 AND t.id=$2 FOR UPDATE OF t",
            [input.businessId,input.transactionId]
          );
          const invoices = await tx.unsafe<{id:string;amountDueMinor:string;status:string}[]>(
            "SELECT id,amount_due_minor::text AS \"amountDueMinor\",status FROM invoices WHERE business_id=$1 AND id=$2 FOR UPDATE",
            [input.businessId,input.invoiceId]
          );
          const transaction = transactions[0], invoice = invoices[0];
          if (!transaction || !invoice) return null;
          const concurrentPrior = await tx.unsafe<AnyRow[]>("SELECT " + allocationSelect + " FROM allocations WHERE business_id=$1 AND idempotency_key=$2 LIMIT 1",[input.businessId,input.idempotencyKey]);
          if (concurrentPrior[0]) {
            if (concurrentPrior[0].requestFingerprint !== fp) throw new ConflictError("This idempotency key was already used for a different allocation request.");
            return { allocation: allocation(concurrentPrior[0]) };
          }
          if (!transaction.eligible) throw new ConflictError("Only unreversed incoming payment transactions can be allocated.");
          if (invoice.status === "VOID") throw new ConflictError("A void invoice cannot receive an allocation.");
          if (invoice.status === "DRAFT") throw new ConflictError("A recurring invoice draft must be manually issued before it can receive an allocation.");
          const totalsSql = "SELECT COALESCE(SUM(GREATEST(a.amount_minor-COALESCE(r.reversed_minor,0),0)),0)::text AS \"effectiveMinor\" FROM allocations a LEFT JOIN LATERAL (SELECT COALESCE(SUM(ar.amount_minor),0)::bigint AS reversed_minor FROM allocation_reversals ar WHERE ar.business_id=a.business_id AND ar.allocation_id=a.id) r ON true WHERE a.business_id=$1 AND a.%s=$2";
          const txTotals = await tx.unsafe<{effectiveMinor:string}[]>(totalsSql.replace("%s","transaction_id"),[input.businessId,input.transactionId]);
          const invTotals = await tx.unsafe<{effectiveMinor:string}[]>(totalsSql.replace("%s","invoice_id"),[input.businessId,input.invoiceId]);
          const available = BigInt(transaction.amountMinor) - BigInt(txTotals[0]?.effectiveMinor ?? "0");
          const outstanding = BigInt(invoice.amountDueMinor) - BigInt(invTotals[0]?.effectiveMinor ?? "0");
          if (amount > available) throw new ConflictError("Allocation exceeds the transaction's available unallocated amount.",{availableMinor:available.toString()});
          if (amount > outstanding) throw new ConflictError("Allocation exceeds the invoice's outstanding balance.",{outstandingMinor:outstanding.toString()});
          const rows = await tx.unsafe<AnyRow[]>(
            "INSERT INTO allocations (business_id,transaction_id,invoice_id,amount_minor,allocation_type,source,idempotency_key,request_fingerprint,created_by) VALUES ($1,$2,$3,$4::bigint,'MANUAL','MANUAL_REVIEW',$5,$6,$7) RETURNING id,business_id AS \"businessId\",transaction_id AS \"transactionId\",invoice_id AS \"invoiceId\",amount_minor::text AS \"amountMinor\",allocation_type AS \"allocationType\",source,created_by AS \"createdBy\",created_at AS \"createdAt\"",
            [input.businessId,input.transactionId,input.invoiceId,input.amountMinor,input.idempotencyKey,fp,input.userId]
          );
          const row = rows[0];
          if (!row) throw new Error("Allocation insert returned no record.");
          await syncInvoicePaymentCase(tx,{businessId:input.businessId,invoiceId:input.invoiceId,userId:input.userId,amountDueMinor:BigInt(invoice.amountDueMinor),remainingOutstanding:outstanding-amount});
          await syncOverpaymentCase(tx,{businessId:input.businessId,transactionId:input.transactionId,userId:input.userId,createIfMissing:false});
          await tx.unsafe(
            "INSERT INTO audit_events (business_id,actor_user_id,action,entity_type,entity_id,after_data) VALUES ($1,$2,'ALLOCATION_CREATED','ALLOCATION',$3,$4::jsonb)",
            [input.businessId,input.userId,String(row.id),JSON.stringify({transactionId:input.transactionId,invoiceId:input.invoiceId,amountMinor:input.amountMinor})]
          );
          return { allocation: allocation(row) };
        });
      } catch (error) {
        if (!uniqueViolation(error)) throw error;
        const prior = await findAllocation(input.businessId,input.idempotencyKey,fp);
        if (prior) return prior;
        throw new ConflictError("An allocation with this idempotency key already exists.");
      }
    },

    async acceptProposal(input) {
      const fp = hash({operation:"ACCEPT_PROPOSAL",businessId:input.businessId,runId:input.runId,proposalId:input.proposalId,amountMinor:input.amountMinor ?? null});
      try {
        return await sql.begin(async (tx) => {
          if (!(await canManage(tx,input.businessId,input.userId))) return null;
          const prior = await tx.unsafe<AnyRow[]>("SELECT " + allocationSelect + " FROM allocations WHERE business_id=$1 AND idempotency_key=$2 LIMIT 1",[input.businessId,input.idempotencyKey]);
          if (prior[0]) {
            if (prior[0].requestFingerprint !== fp) throw new ConflictError("This idempotency key was already used for a different proposal acceptance.");
            return { allocation: allocation(prior[0]) };
          }
          const proposals = await tx.unsafe<{id:string;transactionId:string;invoiceId:string;proposedAmountMinor:string;matchRule:string;status:string}[]>(
            "SELECT id,transaction_id AS \"transactionId\",invoice_id AS \"invoiceId\",proposed_amount_minor::text AS \"proposedAmountMinor\",match_rule AS \"matchRule\",status FROM match_proposals WHERE business_id=$1 AND reconciliation_run_id=$2 AND id=$3 FOR UPDATE",
            [input.businessId,input.runId,input.proposalId]
          );
          const proposal = proposals[0];
          if (!proposal) return null;
          const concurrentPrior = await tx.unsafe<AnyRow[]>("SELECT " + allocationSelect + " FROM allocations WHERE business_id=$1 AND idempotency_key=$2 LIMIT 1",[input.businessId,input.idempotencyKey]);
          if (concurrentPrior[0]) {
            if (concurrentPrior[0].requestFingerprint !== fp) throw new ConflictError("This idempotency key was already used for a different proposal acceptance.");
            return { allocation: allocation(concurrentPrior[0]) };
          }
          if (proposal.status !== "SUGGESTED" && proposal.status !== "AUTOMATICALLY_ACCEPTED") throw new ConflictError("Only pending reconciliation proposals can be accepted.");
          const amount = positive(input.amountMinor ?? proposal.proposedAmountMinor);
          if (amount > BigInt(proposal.proposedAmountMinor)) throw new ConflictError("Accepted amount cannot exceed the proposed amount.");
          const transactions = await tx.unsafe<{id:string;amountMinor:string;eligible:boolean}[]>(
            "SELECT t.id,t.amount_minor::text AS \"amountMinor\",(t.transaction_type='PAYMENT' AND t.direction='CREDIT' AND t.reversal_of_transaction_id IS NULL AND NOT EXISTS (SELECT 1 FROM transactions r WHERE r.business_id=t.business_id AND r.reversal_of_transaction_id=t.id)) AS eligible FROM transactions t WHERE t.business_id=$1 AND t.id=$2 FOR UPDATE OF t",
            [input.businessId,proposal.transactionId]
          );
          const invoices = await tx.unsafe<{id:string;amountDueMinor:string;status:string}[]>(
            "SELECT id,amount_due_minor::text AS \"amountDueMinor\",status FROM invoices WHERE business_id=$1 AND id=$2 FOR UPDATE",
            [input.businessId,proposal.invoiceId]
          );
          const transaction = transactions[0], invoice = invoices[0];
          if (!transaction || !invoice) return null;
          if (!transaction.eligible) throw new ConflictError("Only unreversed incoming payment transactions can be allocated.");
          if (invoice.status === "VOID") throw new ConflictError("A void invoice cannot receive an allocation.");
          if (invoice.status === "DRAFT") throw new ConflictError("A recurring invoice draft must be manually issued before it can receive an allocation.");
          const totalsSql = "SELECT COALESCE(SUM(GREATEST(a.amount_minor-COALESCE(r.reversed_minor,0),0)),0)::text AS \"effectiveMinor\" FROM allocations a LEFT JOIN LATERAL (SELECT COALESCE(SUM(ar.amount_minor),0)::bigint AS reversed_minor FROM allocation_reversals ar WHERE ar.business_id=a.business_id AND ar.allocation_id=a.id) r ON true WHERE a.business_id=$1 AND a.%s=$2";
          const txTotals = await tx.unsafe<{effectiveMinor:string}[]>(totalsSql.replace("%s","transaction_id"),[input.businessId,proposal.transactionId]);
          const invTotals = await tx.unsafe<{effectiveMinor:string}[]>(totalsSql.replace("%s","invoice_id"),[input.businessId,proposal.invoiceId]);
          const available = BigInt(transaction.amountMinor)-BigInt(txTotals[0]?.effectiveMinor ?? "0");
          const outstanding = BigInt(invoice.amountDueMinor)-BigInt(invTotals[0]?.effectiveMinor ?? "0");
          if (amount > available) throw new ConflictError("Proposal is stale: accepted amount exceeds the transaction's current available balance.",{availableMinor:available.toString()});
          if (amount > outstanding) throw new ConflictError("Proposal is stale: accepted amount exceeds the invoice's current outstanding balance. Accept only the outstanding amount explicitly.",{outstandingMinor:outstanding.toString()});
          const rows = await tx.unsafe<AnyRow[]>(
            "INSERT INTO allocations (business_id,transaction_id,invoice_id,amount_minor,allocation_type,source,reconciliation_run_id,match_proposal_id,idempotency_key,request_fingerprint,created_by) VALUES ($1,$2,$3,$4::bigint,$5,'RECONCILIATION',$6,$7,$8,$9,$10) RETURNING id,business_id AS \"businessId\",transaction_id AS \"transactionId\",invoice_id AS \"invoiceId\",amount_minor::text AS \"amountMinor\",allocation_type AS \"allocationType\",source,created_by AS \"createdBy\",created_at AS \"createdAt\"",
            [input.businessId,proposal.transactionId,proposal.invoiceId,amount.toString(),(proposal.status === "AUTOMATICALLY_ACCEPTED" || proposal.matchRule === "EXACT_RECEIPT_CODE" || proposal.matchRule === "EXACT_REFERENCE") ? "AUTOMATIC" : "MANUAL",input.runId,input.proposalId,input.idempotencyKey,fp,input.userId]
          );
          const row = rows[0];
          if (!row) throw new Error("Proposal allocation insert returned no record.");
          await tx.unsafe("UPDATE match_proposals SET status='MANUALLY_ACCEPTED' WHERE business_id=$1 AND id=$2",[input.businessId,input.proposalId]);
          await syncInvoicePaymentCase(tx,{businessId:input.businessId,invoiceId:proposal.invoiceId,userId:input.userId,amountDueMinor:BigInt(invoice.amountDueMinor),remainingOutstanding:outstanding-amount});
          const overpaymentRows = await tx.unsafe<{overpayment:boolean}[]>("SELECT COALESCE((explanation->>'overpayment')::boolean,(explanation->'evidence'->>'overpayment')::boolean,false) AS overpayment FROM match_proposals WHERE business_id=$1 AND id=$2",[input.businessId,input.proposalId]);
          await syncOverpaymentCase(tx,{businessId:input.businessId,transactionId:proposal.transactionId,userId:input.userId,createIfMissing:Boolean(overpaymentRows[0]?.overpayment)});
          await tx.unsafe("INSERT INTO audit_events (business_id,actor_user_id,action,entity_type,entity_id,after_data) VALUES ($1,$2,'RECONCILIATION_PROPOSAL_ACCEPTED','ALLOCATION',$3,$4::jsonb)",[input.businessId,input.userId,String(row.id),JSON.stringify({runId:input.runId,proposalId:input.proposalId,transactionId:proposal.transactionId,invoiceId:proposal.invoiceId,amountMinor:amount.toString()})]);
          return { allocation: allocation(row) };
        });
      } catch (error) {
        if (!uniqueViolation(error)) throw error;
        const prior = await findAllocation(input.businessId,input.idempotencyKey,fp);
        if (prior) return prior;
        throw new ConflictError("This reconciliation proposal has already been allocated or the idempotency key is already in use.");
      }
    },

    async rejectProposal(input) {
      const reason = input.reason.trim();
      if (reason.length < 3 || reason.length > 500) throw new ValidationError("A proposal rejection reason between 3 and 500 characters is required.");
      return sql.begin(async (tx) => {
        if (!(await canManage(tx,input.businessId,input.userId))) return null;
        const rows = await tx.unsafe<{id:string;status:string}[]>("SELECT id,status FROM match_proposals WHERE business_id=$1 AND reconciliation_run_id=$2 AND id=$3 FOR UPDATE",[input.businessId,input.runId,input.proposalId]);
        const proposal = rows[0];
        if (!proposal) return null;
        if (proposal.status === "REJECTED") return {proposalId:proposal.id,status:"REJECTED" as const};
        if (proposal.status !== "SUGGESTED" && proposal.status !== "AUTOMATICALLY_ACCEPTED") throw new ConflictError("Only pending reconciliation proposals can be rejected.");
        await tx.unsafe("UPDATE match_proposals SET status='REJECTED' WHERE business_id=$1 AND id=$2",[input.businessId,input.proposalId]);
        await tx.unsafe("INSERT INTO audit_events (business_id,actor_user_id,action,entity_type,entity_id,after_data) VALUES ($1,$2,'RECONCILIATION_PROPOSAL_REJECTED','MATCH_PROPOSAL',$3,$4::jsonb)",[input.businessId,input.userId,input.proposalId,JSON.stringify({runId:input.runId,reason})]);
        return {proposalId:input.proposalId,status:"REJECTED" as const};
      });
    },

    async linkTransactionReversal(input) {
      if (input.transactionId === input.originalTransactionId) throw new ValidationError("A transaction cannot be linked as a reversal of itself.");
      return sql.begin(async (tx) => {
        if (!(await canManage(tx,input.businessId,input.userId))) return null;
        const rows = await tx.unsafe<{id:string;transactionType:string;direction:string;amountMinor:string;reversalOfTransactionId:string|null}[]>(
          "SELECT id,transaction_type AS \"transactionType\",direction,amount_minor::text AS \"amountMinor\",reversal_of_transaction_id AS \"reversalOfTransactionId\" FROM transactions WHERE business_id=$1 AND id IN ($2,$3) ORDER BY id FOR UPDATE",
          [input.businessId,input.transactionId,input.originalTransactionId]
        );
        const reversalRow = rows.find((row) => row.id === input.transactionId);
        const original = rows.find((row) => row.id === input.originalTransactionId);
        if (!reversalRow || !original) return null;
        if (reversalRow.transactionType !== "REVERSAL" && reversalRow.transactionType !== "REFUND") throw new ConflictError("Only imported REVERSAL or REFUND transactions can be linked.");
        if (reversalRow.direction !== "DEBIT" || original.transactionType !== "PAYMENT" || original.direction !== "CREDIT" || original.reversalOfTransactionId !== null) {
          throw new ConflictError("A reversal must be a debit linked to an unreversed incoming payment.");
        }
        if (reversalRow.reversalOfTransactionId) {
          if (reversalRow.reversalOfTransactionId === original.id) return { transactionId: reversalRow.id, originalTransactionId: original.id, linked: true };
          throw new ConflictError("This reversal transaction is already linked to another payment.");
        }
        const linkedRows = await tx.unsafe<{amountMinor:string}[]>(
          "SELECT COALESCE(SUM(amount_minor),0)::text AS \"amountMinor\" FROM transactions WHERE business_id=$1 AND reversal_of_transaction_id=$2",
          [input.businessId,original.id]
        );
        const alreadyReversed = BigInt(linkedRows[0]?.amountMinor ?? "0");
        if (alreadyReversed + BigInt(reversalRow.amountMinor) > BigInt(original.amountMinor)) {
          throw new ConflictError("Linked reversals cannot exceed the original payment amount.",{originalAmountMinor:original.amountMinor,alreadyReversedMinor:alreadyReversed.toString()});
        }
        await tx.unsafe("UPDATE transactions SET reversal_of_transaction_id=$3 WHERE business_id=$1 AND id=$2",[input.businessId,reversalRow.id,original.id]);
        const allocatedRows = await tx.unsafe<{effectiveMinor:string}[]>(
          "SELECT COALESCE(SUM(GREATEST(a.amount_minor-COALESCE(r.reversed_minor,0),0)),0)::text AS \"effectiveMinor\" FROM allocations a LEFT JOIN LATERAL (SELECT COALESCE(SUM(ar.amount_minor),0)::bigint AS reversed_minor FROM allocation_reversals ar WHERE ar.business_id=a.business_id AND ar.allocation_id=a.id) r ON true WHERE a.business_id=$1 AND a.transaction_id=$2",
          [input.businessId,original.id]
        );
        const effectiveAllocated = BigInt(allocatedRows[0]?.effectiveMinor ?? "0");
        if (effectiveAllocated > 0n) {
          await tx.unsafe(
            "INSERT INTO exceptions (business_id,transaction_id,exception_type,status,priority,description) VALUES ($1,$2,'REVERSAL_REVIEW','OPEN','HIGH',$3) ON CONFLICT (business_id,transaction_id,exception_type) WHERE transaction_id IS NOT NULL AND status IN ('OPEN','IN_REVIEW') DO UPDATE SET priority='HIGH',description=EXCLUDED.description",
            [input.businessId,original.id,"An imported reversal of "+formatMoneyMinorUnits(reversalRow.amountMinor)+" is linked to this payment. Review and explicitly reverse the affected invoice allocations; no allocations were changed automatically."]
          );
        } else {
          const resolved = await tx.unsafe<{id:string}[]>(
            "UPDATE exceptions SET status='RESOLVED',resolution_note='The reversal was linked to the original payment. No effective invoice allocations remain to review.',resolved_by=$3,resolved_at=now() WHERE business_id=$1 AND transaction_id=$2 AND exception_type='REVERSAL_REVIEW' AND status IN ('OPEN','IN_REVIEW') RETURNING id",
            [input.businessId,original.id,input.userId]
          );
          for (const exception of resolved) {
            await tx.unsafe(
              "INSERT INTO audit_events (business_id,actor_user_id,action,entity_type,entity_id,after_data) VALUES ($1,$2,'EXCEPTION_AUTO_RESOLVED','EXCEPTION',$3,$4::jsonb)",
              [input.businessId,input.userId,exception.id,JSON.stringify({reason:"The reversal was linked and no effective invoice allocations remain to review.",transactionId:original.id,exceptionType:"REVERSAL_REVIEW"})]
            );
          }
        }
        await syncOverpaymentCase(tx,{businessId:input.businessId,transactionId:original.id,userId:input.userId,createIfMissing:false});
        await tx.unsafe(
          "INSERT INTO audit_events (business_id,actor_user_id,action,entity_type,entity_id,after_data) VALUES ($1,$2,'TRANSACTION_REVERSAL_LINKED','TRANSACTION',$3,$4::jsonb)",
          [input.businessId,input.userId,reversalRow.id,JSON.stringify({originalTransactionId:original.id,reversalTransactionId:reversalRow.id,reversalAmountMinor:reversalRow.amountMinor,effectiveAllocatedMinor:effectiveAllocated.toString()})]
        );
        return { transactionId: reversalRow.id, originalTransactionId: original.id, linked: true };
      });
    },

    async reverseAllocation(input) {
      const amount = positive(input.amountMinor);
      const reason = input.reason.trim();
      if (!reason) throw new ValidationError("A reversal reason is required.");
      const fp = hash({operation:"ALLOCATION_REVERSAL",businessId:input.businessId,allocationId:input.allocationId,amountMinor:input.amountMinor,reason});
      try {
        return await sql.begin(async (tx) => {
          if (!(await canManage(tx,input.businessId,input.userId))) return null;
          const prior = await tx.unsafe<AnyRow[]>("SELECT " + reversalSelect + " FROM allocation_reversals WHERE business_id=$1 AND idempotency_key=$2 LIMIT 1",[input.businessId,input.idempotencyKey]);
          if (prior[0]) {
            if (prior[0].requestFingerprint !== fp) throw new ConflictError("This idempotency key was already used for a different reversal request.");
            return { reversal: reversal(prior[0]) };
          }
          const allocations = await tx.unsafe<{id:string;transactionId:string;invoiceId:string;amountMinor:string}[]>("SELECT id,transaction_id AS \"transactionId\",invoice_id AS \"invoiceId\",amount_minor::text AS \"amountMinor\" FROM allocations WHERE business_id=$1 AND id=$2 FOR UPDATE",[input.businessId,input.allocationId]);
          const current = allocations[0];
          if (!current) return null;
          const concurrentPrior = await tx.unsafe<AnyRow[]>("SELECT " + reversalSelect + " FROM allocation_reversals WHERE business_id=$1 AND idempotency_key=$2 LIMIT 1",[input.businessId,input.idempotencyKey]);
          if (concurrentPrior[0]) {
            if (concurrentPrior[0].requestFingerprint !== fp) throw new ConflictError("This idempotency key was already used for a different reversal request.");
            return { reversal: reversal(concurrentPrior[0]) };
          }
          const transactionLocks = await tx.unsafe("SELECT id FROM transactions WHERE business_id=$1 AND id=$2 FOR UPDATE",[input.businessId,current.transactionId]);
          const invoiceLocks = await tx.unsafe<{id:string;amountDueMinor:string}[]>("SELECT id,amount_due_minor::text AS \"amountDueMinor\" FROM invoices WHERE business_id=$1 AND id=$2 FOR UPDATE",[input.businessId,current.invoiceId]);
          const invoice = invoiceLocks[0];
          if (!transactionLocks.length || !invoice) return null;
          const totals = await tx.unsafe<{amountMinor:string}[]>("SELECT COALESCE(SUM(amount_minor),0)::text AS \"amountMinor\" FROM allocation_reversals WHERE business_id=$1 AND allocation_id=$2",[input.businessId,input.allocationId]);
          const effective = BigInt(current.amountMinor) - BigInt(totals[0]?.amountMinor ?? "0");
          if (amount > effective) throw new ConflictError("Reversal exceeds the allocation's remaining effective amount.",{effectiveMinor:effective.toString()});
          const rows = await tx.unsafe<AnyRow[]>(
            "INSERT INTO allocation_reversals (business_id,allocation_id,amount_minor,reason,reversed_by,idempotency_key,request_fingerprint) VALUES ($1,$2,$3::bigint,$4,$5,$6,$7) RETURNING id,allocation_id AS \"allocationId\",amount_minor::text AS \"amountMinor\",reason,reversed_by AS \"reversedBy\",created_at AS \"createdAt\"",
            [input.businessId,input.allocationId,input.amountMinor,reason,input.userId,input.idempotencyKey,fp]
          );
          const row = rows[0];
          if (!row) throw new Error("Allocation reversal insert returned no record.");
          await tx.unsafe(
            "INSERT INTO audit_events (business_id,actor_user_id,action,entity_type,entity_id,after_data) VALUES ($1,$2,'ALLOCATION_REVERSED','ALLOCATION_REVERSAL',$3,$4::jsonb)",
            [input.businessId,input.userId,String(row.id),JSON.stringify({allocationId:input.allocationId,amountMinor:input.amountMinor,reason})]
          );
          const invoiceTotals = await tx.unsafe<{effectiveMinor:string}[]>(
            "SELECT COALESCE(SUM(GREATEST(a.amount_minor-COALESCE(r.reversed_minor,0),0)),0)::text AS \"effectiveMinor\" FROM allocations a LEFT JOIN LATERAL (SELECT COALESCE(SUM(ar.amount_minor),0)::bigint AS reversed_minor FROM allocation_reversals ar WHERE ar.business_id=a.business_id AND ar.allocation_id=a.id) r ON true WHERE a.business_id=$1 AND a.invoice_id=$2",
            [input.businessId,current.invoiceId]
          );
          const remainingOutstanding = BigInt(invoice.amountDueMinor)-BigInt(invoiceTotals[0]?.effectiveMinor ?? "0");
          await syncInvoicePaymentCase(tx,{businessId:input.businessId,invoiceId:current.invoiceId,userId:input.userId,amountDueMinor:BigInt(invoice.amountDueMinor),remainingOutstanding});
          const overpaymentHistory = await tx.unsafe<{id:string}[]>("SELECT id FROM exceptions WHERE business_id=$1 AND transaction_id=$2 AND exception_type='OVERPAYMENT' LIMIT 1",[input.businessId,current.transactionId]);
          await syncOverpaymentCase(tx,{businessId:input.businessId,transactionId:current.transactionId,userId:input.userId,createIfMissing:overpaymentHistory.length>0});
          return { reversal: reversal(row) };
        });
      } catch (error) {
        if (!uniqueViolation(error)) throw error;
        const prior = await findReversal(input.businessId,input.idempotencyKey,fp);
        if (prior) return prior;
        throw new ConflictError("An allocation reversal with this idempotency key already exists.");
      }
    },

    async acceptProposalsBulk(input) {
      const proposalIds = [...new Set(input.proposalIds)].sort();
      const requestHash = hash({ operation: "BULK_ACCEPT_PROPOSALS", businessId: input.businessId, runId: input.runId, proposalIds });
      if (!(await canManage(sql, input.businessId, input.userId))) return null;
      const operationId = await sql.begin(async (tx) => {
        if (!(await canManage(tx, input.businessId, input.userId))) return null;
        const [created] = await tx<Array<{ id: string }>>`
          INSERT INTO bulk_operations (business_id, idempotency_key, operation_type, request_hash, status, actor_user_id)
          VALUES (${input.businessId}, ${input.idempotencyKey}, 'BULK_RECONCILIATION', ${requestHash}, 'PENDING', ${input.userId})
          ON CONFLICT DO NOTHING RETURNING id
        `;
        if (created) return created.id;
        const [existing] = await tx<Array<{ id: string; requestHash: string; status: string; response: Omit<BulkAcceptProposalsResult, "operationId" | "replayed"> | null }>>`
          SELECT id, request_hash AS "requestHash", status, response FROM bulk_operations
          WHERE business_id = ${input.businessId} AND idempotency_key = ${input.idempotencyKey} FOR UPDATE
        `;
        if (!existing) throw new ConflictError("The idempotency key could not be matched to an operation.");
        if (existing.requestHash !== requestHash) throw new ConflictError("This idempotency key was already used for a different bulk request.");
        if (existing.status !== "COMPLETED" || !existing.response) throw new ConflictError("This bulk request is still being processed. Retry shortly.");
        return { replay: { operationId: existing.id, ...existing.response, replayed: true as const } };
      });
      if (operationId === null) return null;
      if (typeof operationId === "object") return operationId.replay;
      const operationIdString = operationId;
      const run = await sql<Array<{ id: string }>>`SELECT id FROM reconciliation_runs WHERE business_id = ${input.businessId} AND id = ${input.runId} LIMIT 1`;
      if (!run.length) {
        await sql`UPDATE bulk_operations SET status = 'FAILED', completed_at = now() WHERE id = ${operationIdString}`;
        return null;
      }
      const proposals = await sql<Array<{ id: string; matchRule: string; confidence: string; status: string; explanation: Record<string, unknown> }>>`
        SELECT id, match_rule AS "matchRule", confidence, status, explanation FROM match_proposals
        WHERE business_id = ${input.businessId} AND reconciliation_run_id = ${input.runId} AND id = ANY(${proposalIds}::uuid[])
      `;
      const byId = new Map(proposals.map((proposal) => [proposal.id, proposal]));
      const outcomes: BulkProposalOutcome[] = [];
      for (const proposalId of proposalIds) {
        const proposal = byId.get(proposalId);
        if (!proposal) { outcomes.push({ proposalId, status: "FAILED", message: "Proposal not found in this run." }); continue; }
        if (proposal.status !== "SUGGESTED" && proposal.status !== "AUTOMATICALLY_ACCEPTED") { outcomes.push({ proposalId, status: "SKIPPED", message: `Proposal is already ${proposal.status.toLowerCase()}.` }); continue; }
        const evidence = (proposal.explanation?.evidence ?? {}) as Record<string, unknown>;
        const overpayment = evidence.overpayment === true;
        const exactRule = proposal.matchRule === "EXACT_RECEIPT_CODE" || proposal.matchRule === "EXACT_REFERENCE";
        if (!exactRule || proposal.confidence !== "HIGH" || overpayment) {
          outcomes.push({ proposalId, status: "FAILED", message: "Only high-confidence exact-reference proposals without an overpayment can be accepted in bulk. Accept this proposal individually after review." });
          continue;
        }
        try {
          const accepted = await repository.acceptProposal({
            businessId: input.businessId, userId: input.userId, runId: input.runId, proposalId,
            idempotencyKey: `bulk-${hash({ operationId: operationIdString, proposalId }).slice(0, 32)}`,
          });
          if (!accepted) { outcomes.push({ proposalId, status: "FAILED", message: "Proposal not found or access denied." }); continue; }
          outcomes.push({ proposalId, status: "SUCCEEDED", message: "Allocated.", allocation: accepted.allocation });
        } catch (error) {
          outcomes.push({ proposalId, status: "FAILED", message: error instanceof ConflictError ? error.message : "The proposal could not be accepted." });
        }
      }
      const result = {
        operationId: operationIdString,
        outcomes,
        succeeded: outcomes.filter((item) => item.status === "SUCCEEDED").length,
        failed: outcomes.filter((item) => item.status !== "SUCCEEDED").length,
        replayed: false,
      };
      const stored: Omit<BulkAcceptProposalsResult, "operationId" | "replayed"> = { outcomes: result.outcomes, succeeded: result.succeeded, failed: result.failed };
      await sql.begin(async (tx) => {
        await tx`INSERT INTO audit_events (business_id, actor_user_id, action, entity_type, entity_id, after_data)
          VALUES (${input.businessId}, ${input.userId}, 'BULK_PROPOSAL_OPERATION', 'BUSINESS', ${input.businessId},
            ${JSON.stringify({ operationId: operationIdString, runId: input.runId, requested: proposalIds.length, succeeded: result.succeeded, failed: result.failed })}::jsonb)`;
        await tx`UPDATE bulk_operations SET status = 'COMPLETED', response = ${JSON.stringify(stored)}::jsonb, completed_at = now() WHERE id = ${operationIdString}`;
      });
      return result;
    },
  };
  return repository;
}
