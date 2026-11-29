import { findCombinedEvidenceCandidates, findPreIssuePhoneAndAmountCandidates } from "../candidates/index.js";
import { assertValidInput, compareInvoices, compareTransactions, isDateInPeriod, isEligibleInvoice, isEligiblePayment, normalizeName, normalizePhone, normalizeReference, transactionDateOf } from "../rules/index.js";
import type { MatchConfidence, MatchExplanation, MatchProposal, MatchProposalStatus, MatchRule, ReconciliationInput, ReconciliationInvoice, ReconciliationResult, ReconciliationTransaction, TransactionOutcome, UnmatchedTransaction } from "../types/index.js";

interface ExactCandidate { invoice: ReconciliationInvoice; rule: "EXACT_RECEIPT_CODE" | "EXACT_REFERENCE"; remainingMinor: bigint; }

function exactReferenceMatches(reference: string | null, invoice: ReconciliationInvoice): boolean {
  const normalized = normalizeReference(reference);
  return normalized !== null && (normalized === normalizeReference(invoice.paymentReference) || normalized === normalizeReference(invoice.invoiceNumber));
}

function proposal(input: {
  transaction: ReconciliationTransaction;
  invoice: ReconciliationInvoice;
  rule: MatchRule;
  amountMinor: bigint;
  confidence: MatchConfidence;
  status: MatchProposalStatus;
  reasons: string[];
  evidence: Record<string, string | number | boolean | null>;
}): MatchProposal {
  const explanation: MatchExplanation = { rule: input.rule, reasons: input.reasons, evidence: input.evidence };
  return { transactionId: input.transaction.id, invoiceId: input.invoice.id, proposedAmountMinor: input.amountMinor, rule: input.rule, confidence: input.confidence, status: input.status, explanation };
}

function outcome(transactionId: string, outcomeValue: TransactionOutcome["outcome"], reasonCode: string, reason: string, proposedMatchCount = 0): TransactionOutcome {
  return { transactionId, outcome: outcomeValue, reasonCode, reason, proposedMatchCount };
}

function exactProposal(transaction: ReconciliationTransaction, candidate: ExactCandidate): MatchProposal {
  const overpayment = transaction.availableMinor > candidate.remainingMinor;
  const amountMinor = overpayment ? candidate.remainingMinor : transaction.availableMinor;
  return proposal({
    transaction, invoice: candidate.invoice, rule: candidate.rule, amountMinor,
    confidence: overpayment ? "MEDIUM" : "HIGH", status: "SUGGESTED",
    reasons: overpayment
      ? ["The exact identifier points to one eligible invoice, but the payment exceeds its remaining balance. Review the excess before allocating."]
      : [candidate.rule === "EXACT_RECEIPT_CODE" ? "The transaction receipt code exactly identifies one eligible invoice." : "The transaction account reference exactly identifies one eligible invoice.", "The available payment amount does not exceed the invoice's remaining balance. This is a strong candidate, but it still requires your approval before any allocation is created."],
    evidence: {
      receiptCode: transaction.receiptCode, accountReference: transaction.accountReference,
      invoiceNumber: candidate.invoice.invoiceNumber, paymentReference: candidate.invoice.paymentReference,
      availableMinor: transaction.availableMinor.toString(), outstandingMinor: candidate.remainingMinor.toString(), overpayment,
    },
  });
}

function overpaymentReason(value: MatchProposal): boolean {
  return value.explanation.evidence.overpayment === true;
}

function ambiguousExactProposal(transaction: ReconciliationTransaction, candidate: ExactCandidate): MatchProposal {
  return proposal({
    transaction, invoice: candidate.invoice, rule: candidate.rule, amountMinor: transaction.availableMinor < candidate.remainingMinor ? transaction.availableMinor : candidate.remainingMinor,
    confidence: "HIGH", status: "SUGGESTED",
    reasons: ["An exact identifier matched more than one eligible invoice or conflicts with another exact identifier. Human review is required."],
    evidence: { receiptCode: transaction.receiptCode, accountReference: transaction.accountReference, invoiceNumber: candidate.invoice.invoiceNumber, paymentReference: candidate.invoice.paymentReference, availableMinor: transaction.availableMinor.toString(), outstandingMinor: candidate.remainingMinor.toString() },
  });
}

function combinedProposal(transaction: ReconciliationTransaction, candidate: ReturnType<typeof findCombinedEvidenceCandidates>[number]): MatchProposal {
  return proposal({
    transaction, invoice: candidate.invoice, rule: "COMBINED_EVIDENCE", amountMinor: candidate.proposedAmountMinor,
    confidence: candidate.nameMatch ? "HIGH" : "MEDIUM", status: "SUGGESTED",
    reasons: ["The available amount, normalized payer phone and transaction date after invoice issue date agree. This is a candidate only and must be reviewed."],
    evidence: {
      availableMinor: transaction.availableMinor.toString(), outstandingMinor: candidate.invoice.outstandingMinor.toString(), amountMatch: candidate.amountMatch,
      payerPhone: normalizePhone(transaction.payerPhone), customerPhone: normalizePhone(candidate.invoice.customerPhone),
      payerNameMatch: candidate.nameMatch, transactionDate: transactionDateOf(transaction), issueDate: candidate.invoice.issueDate,
      dueDate: candidate.invoice.dueDate, afterDueDate: candidate.afterDueDate,
    },
  });
}

function exactCandidatesFor(transaction: ReconciliationTransaction, invoices: readonly ReconciliationInvoice[], remaining: ReadonlyMap<string, bigint>): { candidates: ExactCandidate[]; receiptIds: Set<string>; referenceIds: Set<string>; rawMatches: ReconciliationInvoice[] } {
  const rawMatches = invoices.filter((invoice) => exactReferenceMatches(transaction.receiptCode, invoice) || exactReferenceMatches(transaction.accountReference, invoice));
  const receipt = invoices.filter((invoice) => exactReferenceMatches(transaction.receiptCode, invoice) && isEligibleInvoice(invoice, remaining.get(invoice.id) ?? 0n) && invoice.currency === transaction.currency);
  const reference = invoices.filter((invoice) => exactReferenceMatches(transaction.accountReference, invoice) && isEligibleInvoice(invoice, remaining.get(invoice.id) ?? 0n) && invoice.currency === transaction.currency);
  const receiptIds = new Set(receipt.map((invoice) => invoice.id));
  const referenceIds = new Set(reference.map((invoice) => invoice.id));
  const byId = new Map<string, ExactCandidate>();
  for (const invoice of rawMatches) {
    const remainingMinor = remaining.get(invoice.id) ?? 0n;
    if (!isEligibleInvoice(invoice, remainingMinor) || invoice.currency !== transaction.currency) continue;
    const rule = receiptIds.has(invoice.id) ? "EXACT_RECEIPT_CODE" : "EXACT_REFERENCE";
    byId.set(invoice.id, { invoice, rule, remainingMinor });
  }
  return { candidates: [...byId.values()].sort((a, b) => compareInvoices(a.invoice, b.invoice)), receiptIds, referenceIds, rawMatches };
}

export function reconcileTransactions(input: ReconciliationInput): ReconciliationResult {
  assertValidInput(input.businessId, input.transactions, input.invoices, input.period);
  const invoices = [...input.invoices].sort(compareInvoices);
  const remaining = new Map(invoices.map((invoice) => [invoice.id, invoice.outstandingMinor]));
  const eligibleInvoiceCount = invoices.filter((invoice) => isEligibleInvoice(invoice)).length;
  const transactions = [...input.transactions].sort(compareTransactions);
  const proposals: MatchProposal[] = [];
  const transactionOutcomes: TransactionOutcome[] = [];

  for (const transaction of transactions) {
    const transactionDate = transactionDateOf(transaction);
    if (transaction.reviewRequiredReason) {
      transactionOutcomes.push(outcome(transaction.id, "EXCLUDED", "REVERSAL_REVIEW_REQUIRED", transaction.reviewRequiredReason));
      continue;
    }
    if (!isEligiblePayment(transaction)) {
      transactionOutcomes.push(outcome(transaction.id, "EXCLUDED", "INELIGIBLE_TRANSACTION", "Only incoming payment transactions with an available balance can be reconciled."));
      continue;
    }
    if (!isDateInPeriod(transactionDate, input.period)) {
      transactionOutcomes.push(outcome(transaction.id, "EXCLUDED", "OUTSIDE_PERIOD", "The transaction date is outside the selected reconciliation period."));
      continue;
    }

    const exact = exactCandidatesFor(transaction, invoices, remaining);
    const { candidates: exactCandidates, receiptIds, referenceIds, rawMatches } = exact;
    if (exactCandidates.length > 0) {
      const conflictingIdentifiers = receiptIds.size > 0 && referenceIds.size > 0 && ![...receiptIds].some((id) => referenceIds.has(id));
      const ambiguous = exactCandidates.length > 1 || conflictingIdentifiers;
      if (ambiguous) {
        const created = exactCandidates.map((candidate) => ambiguousExactProposal(transaction, candidate));
        proposals.push(...created);
        transactionOutcomes.push(outcome(transaction.id, "AMBIGUOUS", conflictingIdentifiers ? "CONFLICTING_IDENTIFIERS" : "AMBIGUOUS_REFERENCE", conflictingIdentifiers ? "Receipt code and account reference point to different eligible invoices." : "The exact identifier points to multiple eligible invoices.", created.length));
        continue;
      }
      const candidate = exactCandidates[0]!;
      const created = exactProposal(transaction, candidate);
      proposals.push(created);
      // Reserve invoice capacity within this run so several unapproved suggestions cannot each claim the same balance.
      // This is only a matching guard; actual invoice balances remain unchanged until a user accepts a proposal.
      remaining.set(candidate.invoice.id, candidate.remainingMinor - created.proposedAmountMinor);
      transactionOutcomes.push(outcome(transaction.id, "SUGGESTED", overpaymentReason(created) ? "OVERPAYMENT_REVIEW" : candidate.rule, created.explanation.reasons[0]!, 1));
      continue;
    }

    const combined = findCombinedEvidenceCandidates(transaction, invoices.filter((invoice) => invoice.currency === transaction.currency && (invoice.status === "OPEN" || invoice.status === "PARTIALLY_PAID")), remaining);
    if (combined.length > 0) {
      const created = combined.map((candidate) => combinedProposal(transaction, candidate));
      proposals.push(...created);
      transactionOutcomes.push(outcome(transaction.id, created.length > 1 ? "AMBIGUOUS" : "SUGGESTED", created.length > 1 ? "AMBIGUOUS_CANDIDATES" : "COMBINED_EVIDENCE", created.length > 1 ? "Several invoices satisfy the combined evidence rules; human review is required." : "Amount, payer phone and transaction date support this candidate, but it is not an automatic match.", created.length));
      continue;
    }

    const matchingCurrencyMismatch = rawMatches.some((invoice) => invoice.currency !== transaction.currency && (invoice.status === "OPEN" || invoice.status === "PARTIALLY_PAID") && invoice.outstandingMinor > 0n);
    const matchingIneligible = rawMatches.some((invoice) => invoice.status === "VOID" || invoice.status === "PAID" || invoice.outstandingMinor === 0n);
    const beforeIssue = findPreIssuePhoneAndAmountCandidates(transaction, invoices.filter((invoice) => invoice.currency === transaction.currency && (invoice.status === "OPEN" || invoice.status === "PARTIALLY_PAID")), remaining);
    if (matchingCurrencyMismatch) {
      transactionOutcomes.push(outcome(transaction.id, "UNMATCHED", "CURRENCY_MISMATCH", "An exact identifier exists, but the transaction and invoice currencies differ."));
    } else if (matchingIneligible) {
      transactionOutcomes.push(outcome(transaction.id, "UNMATCHED", "INVOICE_NOT_ELIGIBLE", "An exact identifier points only to a paid, void or already exhausted invoice."));
    } else if (beforeIssue) {
      transactionOutcomes.push(outcome(transaction.id, "UNMATCHED", "PAYMENT_BEFORE_INVOICE", "The amount and payer phone agree, but the transaction predates the invoice issue date."));
    } else if (rawMatches.length > 0 && exactCandidates.length === 0) {
      transactionOutcomes.push(outcome(transaction.id, "UNMATCHED", "INVOICE_BALANCE_EXHAUSTED", "The matching invoice has no remaining balance in this reconciliation run."));
    } else if (invoices.filter((invoice) => isEligibleInvoice(invoice)).length === 0) {
      transactionOutcomes.push(outcome(transaction.id, "UNMATCHED", "NO_ELIGIBLE_INVOICE", "There are no open invoices with an outstanding balance for this business."));
    } else if (!normalizePhone(transaction.payerPhone) || !transactionDate) {
      transactionOutcomes.push(outcome(transaction.id, "INSUFFICIENT_DATA", "INSUFFICIENT_MATCHING_DATA", "No exact reference matched, and payer phone or transaction date is missing."));
    } else {
      transactionOutcomes.push(outcome(transaction.id, "UNMATCHED", "NO_MATCHING_INVOICE", "No invoice satisfied the exact-reference or combined-evidence rules."));
    }
  }

  const unmatchedTransactions: UnmatchedTransaction[] = transactionOutcomes.flatMap((item) => item.outcome === "UNMATCHED" || item.outcome === "INSUFFICIENT_DATA"
    ? [{ transactionId: item.transactionId, outcome: item.outcome, reasonCode: item.reasonCode, reason: item.reason }]
    : []);
  const unpaidInvoices = invoices.flatMap((invoice) => {
    // Suggestions are not allocations, so report the true outstanding invoice balance.
    const outstandingMinor = invoice.outstandingMinor;
    return isEligibleInvoice(invoice, outstandingMinor) ? [{ invoiceId: invoice.id, outstandingMinor }] : [];
  });
  const matchedCount = transactionOutcomes.filter((item) => item.outcome === "MATCHED").length;
  const suggestedCount = transactionOutcomes.filter((item) => item.outcome === "SUGGESTED" || item.outcome === "AMBIGUOUS").length;
  const unmatchedCount = transactionOutcomes.filter((item) => item.outcome === "UNMATCHED" || item.outcome === "INSUFFICIENT_DATA").length;

  return {
    businessId: input.businessId,
    proposals,
    transactionOutcomes,
    unmatchedTransactions,
    unpaidInvoices,
    summary: { transactionCount: transactionOutcomes.filter((item) => item.outcome !== "EXCLUDED").length, invoiceCount: eligibleInvoiceCount, matchedCount, suggestedCount, unmatchedCount },
  };
}
