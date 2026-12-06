import { findCombinedEvidenceCandidates, findPreIssuePhoneAndAmountCandidates } from "../candidates/index.js";
import { detectTransactionAnomalies, maximumWeightBipartiteMatching, scoreMatchCandidate } from "../algorithms/index.js";
import { findMultiInvoicePaymentGroup, findSplitPaymentGroup } from "../allocation/index.js";
import { assertValidInput, compareInvoices, compareTransactions, isDateInPeriod, isEligibleInvoice, isEligiblePayment, normalizeName, normalizePhone, normalizeReference, transactionDateOf } from "../rules/index.js";
import { resolveReconciliationSettings } from "../settings/index.js";
import type { MatchConfidence, MatchExplanation, MatchProposal, MatchProposalStatus, MatchRule, ReconciliationInput, ReconciliationInvoice, ReconciliationResult, ReconciliationSettings, ReconciliationTransaction, TransactionOutcome, UnmatchedTransaction } from "../types/index.js";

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

function txMin(a: bigint, b: bigint): bigint { return a < b ? a : b; }

function overpaymentReason(value: MatchProposal): boolean {
  return value.explanation.evidence.overpayment === true;
}

function ambiguousExactProposal(transaction: ReconciliationTransaction, candidate: ExactCandidate, conflictingInvoiceNumbers: readonly string[] = []): MatchProposal {
  const identifierConflict = conflictingInvoiceNumbers.length > 0;
  return proposal({
    transaction, invoice: candidate.invoice, rule: candidate.rule, amountMinor: transaction.availableMinor < candidate.remainingMinor ? transaction.availableMinor : candidate.remainingMinor,
    confidence: identifierConflict ? "LOW" : "HIGH", status: "SUGGESTED",
    reasons: [identifierConflict
      ? `The receipt code and account reference point to different invoices (${conflictingInvoiceNumbers.join(", ")}). Do not allocate until the conflicting identifiers have been reviewed.`
      : "An exact identifier matched more than one eligible invoice. Human review is required."],
    evidence: { receiptCode: transaction.receiptCode, accountReference: transaction.accountReference, invoiceNumber: candidate.invoice.invoiceNumber, paymentReference: candidate.invoice.paymentReference, conflictingInvoiceNumbers: identifierConflict ? conflictingInvoiceNumbers.join(", ") : null, availableMinor: transaction.availableMinor.toString(), outstandingMinor: candidate.remainingMinor.toString() },
  });
}

function combinedProposal(transaction: ReconciliationTransaction, candidate: ReturnType<typeof findCombinedEvidenceCandidates>[number]): MatchProposal {
  const overpayment = transaction.availableMinor > candidate.invoice.outstandingMinor;
  const aliasReason = candidate.aliasMatch && !candidate.nameMatch ? ["A business-scoped customer alias also points to this invoice. An alias is supporting evidence only; it never creates an exact match or an automatic allocation."] : [];
  return proposal({
    transaction, invoice: candidate.invoice, rule: "COMBINED_EVIDENCE", amountMinor: candidate.proposedAmountMinor,
    confidence: overpayment ? "MEDIUM" : candidate.nameMatch || candidate.aliasMatch ? "HIGH" : "MEDIUM", status: "SUGGESTED",
    reasons: overpayment
      ? ["The payer and date evidence support this invoice, but the available payment exceeds its remaining balance. Review the excess before allocating.", ...aliasReason]
      : ["The available amount, normalized payer phone and transaction date after invoice issue date agree. This is a candidate only and must be reviewed.", ...aliasReason],
    evidence: {
      availableMinor: transaction.availableMinor.toString(), outstandingMinor: candidate.invoice.outstandingMinor.toString(), amountMatch: candidate.amountMatch, overpayment,
      payerPhone: normalizePhone(transaction.payerPhone), customerPhone: normalizePhone(candidate.invoice.customerPhone),
      payerNameMatch: candidate.nameMatch, customerAliasMatch: candidate.aliasMatch, transactionDate: transactionDateOf(transaction), issueDate: candidate.invoice.issueDate,
      dueDate: candidate.invoice.dueDate, afterDueDate: candidate.afterDueDate,
    },
  });
}

function exactCandidatesFor(transaction: ReconciliationTransaction, invoices: readonly ReconciliationInvoice[], remaining: ReadonlyMap<string, bigint>): { candidates: ExactCandidate[]; receiptIds: Set<string>; referenceIds: Set<string>; rawReceiptIds: Set<string>; rawReferenceIds: Set<string>; rawMatches: ReconciliationInvoice[] } {
  const rawMatches = invoices.filter((invoice) => exactReferenceMatches(transaction.receiptCode, invoice) || exactReferenceMatches(transaction.accountReference, invoice));
  const receiptMatches = invoices.filter((invoice) => exactReferenceMatches(transaction.receiptCode, invoice));
  const referenceMatches = invoices.filter((invoice) => exactReferenceMatches(transaction.accountReference, invoice));
  const receiptIds = new Set(receiptMatches.filter((invoice) => isEligibleInvoice(invoice, remaining.get(invoice.id) ?? 0n) && invoice.currency === transaction.currency).map((invoice) => invoice.id));
  const referenceIds = new Set(referenceMatches.filter((invoice) => isEligibleInvoice(invoice, remaining.get(invoice.id) ?? 0n) && invoice.currency === transaction.currency).map((invoice) => invoice.id));
  const rawReceiptIds = new Set(receiptMatches.map((invoice) => invoice.id));
  const rawReferenceIds = new Set(referenceMatches.map((invoice) => invoice.id));
  const byId = new Map<string, ExactCandidate>();
  for (const invoice of rawMatches) {
    const remainingMinor = remaining.get(invoice.id) ?? 0n;
    if (!isEligibleInvoice(invoice, remainingMinor) || invoice.currency !== transaction.currency) continue;
    const rule = receiptIds.has(invoice.id) ? "EXACT_RECEIPT_CODE" : "EXACT_REFERENCE";
    byId.set(invoice.id, { invoice, rule, remainingMinor });
  }
  return { candidates: [...byId.values()].sort((a, b) => compareInvoices(a.invoice, b.invoice)), receiptIds, referenceIds, rawReceiptIds, rawReferenceIds, rawMatches };
}

export function reconcileTransactions(input: ReconciliationInput): ReconciliationResult {
  assertValidInput(input.businessId, input.transactions, input.invoices, input.period);
  const settings: ReconciliationSettings = resolveReconciliationSettings(input.settings);
  const featureOptions = { useAliases: settings.aliasEvidenceEnabled, enhanceReferences: settings.referenceNormalisationEnabled } as const;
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
    const { candidates: exactCandidates, rawReceiptIds, rawReferenceIds, rawMatches } = exact;
    if (exactCandidates.length > 0) {
      // Check every exact hit, including paid/void or currency-mismatched invoices.
      // Filtering to currently eligible invoices first can hide a genuine conflict
      // and incorrectly turn the one remaining candidate into a clean suggestion.
      const conflictingIdentifiers = rawReceiptIds.size > 0 && rawReferenceIds.size > 0 && (
        rawReceiptIds.size !== 1 || rawReferenceIds.size !== 1 || [...rawReceiptIds][0] !== [...rawReferenceIds][0]
      );
      const ambiguous = exactCandidates.length > 1 || conflictingIdentifiers;
      if (ambiguous) {
        const conflictingInvoiceNumbers = conflictingIdentifiers
          ? rawMatches.map((invoice) => invoice.invoiceNumber).filter((value, index, values) => values.indexOf(value) === index)
          : [];
        const created = exactCandidates.map((candidate) => ambiguousExactProposal(transaction, candidate, conflictingInvoiceNumbers));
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

    const combined = findCombinedEvidenceCandidates(transaction, invoices.filter((invoice) => invoice.currency === transaction.currency && (invoice.status === "OPEN" || invoice.status === "PARTIALLY_PAID")), remaining, featureOptions);
    if (combined.length > 0) {
      const created = combined.map((candidate) => combinedProposal(transaction, candidate));
      proposals.push(...created);
      // A single unambiguous combined-evidence suggestion reserves its invoice
      // capacity for the remainder of this run, just like an exact-reference
      // suggestion. Suggestions remain unposted until the accountant accepts them.
      if (created.length === 1) {
        const candidate = combined[0]!;
        remaining.set(candidate.invoice.id, remaining.get(candidate.invoice.id)! - created[0]!.proposedAmountMinor);
      }
      const hasOverpayment = created.some(overpaymentReason);
      transactionOutcomes.push(outcome(
        transaction.id,
        created.length > 1 ? "AMBIGUOUS" : "SUGGESTED",
        created.length > 1 ? "AMBIGUOUS_CANDIDATES" : hasOverpayment ? "OVERPAYMENT_REVIEW" : "COMBINED_EVIDENCE",
        created.length > 1 ? "Several invoices satisfy the combined evidence rules; human review is required." : hasOverpayment ? "The payer and date evidence support this invoice, but the payment exceeds its remaining balance. Review the excess before allocating." : "Amount, payer phone and transaction date support this candidate, but it is not an automatic match.",
        created.length
      ));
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

  // Grouped settlement pass: bounded subset-sum for several payments settling one invoice,
  // and one payment settling several invoices. Every leg must independently have identity
  // evidence; these remain grouped review suggestions, never automatic allocations.
  const history = settings.historicalPayerEvidenceEnabled ? input.historicalPayerEvidence ?? [] : [];
  const groupEligibleOutcomes = new Set(transactionOutcomes.filter(x => {
    if (x.outcome === "UNMATCHED" || x.outcome === "INSUFFICIENT_DATA") return true;
    if (x.outcome !== "AMBIGUOUS") return false;
    const prior = proposals.filter(p => p.transactionId === x.transactionId);
    return prior.length > 0 && prior.every(p => p.rule === "COMBINED_EVIDENCE");
  }).map(x => x.transactionId));
  const groupTransactions = transactions.filter(tx => groupEligibleOutcomes.has(tx.id));
  const groupedTransactionIds = new Set<string>();
  const groupedInvoiceIds = new Set<string>();

  if (settings.groupedSettlementsEnabled) {
  for (const inv of invoices) {
    if (proposals.some(p => p.invoiceId === inv.id) || groupedInvoiceIds.has(inv.id)) continue;
    const group = findSplitPaymentGroup(groupTransactions.filter(tx => !groupedTransactionIds.has(tx.id)), inv, history);
    if (!group || group.transactionIds.length < 2) continue;
    const groupId = `SPLIT:${inv.id}:${group.transactionIds.join(":")}`;
    for (const transactionId of group.transactionIds) {
      const tx = transactions.find(item => item.id === transactionId)!;
      const candidate = scoreMatchCandidate(tx, inv, history, featureOptions)!;
      const reasons = ["Several identity-supported payments add up exactly to this invoice's outstanding balance.", "Each payment is proposed as a separate allocation leg in the same review group.", "Approve the suggestions individually; no balances change until approval."];
      proposals.push(proposal({
        transaction: tx, invoice: inv, rule: "SPLIT_PAYMENT_GROUP", amountMinor: tx.availableMinor,
        confidence: "MEDIUM", status: "SUGGESTED", reasons,
        evidence: { groupId, groupType: "MULTIPLE_PAYMENTS_TO_ONE_INVOICE", groupTransactionIds: group.transactionIds.join(","), groupTotalMinor: group.totalMinor.toString(), candidateScore: candidate.score },
      }));
      groupedTransactionIds.add(transactionId);
      const index = transactionOutcomes.findIndex(x => x.transactionId === transactionId);
      if (index >= 0) transactionOutcomes[index] = outcome(transactionId, "SUGGESTED", "SPLIT_PAYMENT_GROUP", reasons[0]!, 1);
    }
    groupedInvoiceIds.add(inv.id);
  }

  for (const tx of groupTransactions) {
    if (groupedTransactionIds.has(tx.id)) continue;
    const availableInvoices = invoices.filter(inv => !groupedInvoiceIds.has(inv.id) && !proposals.some(p => p.invoiceId === inv.id));
    const group = findMultiInvoicePaymentGroup(tx, availableInvoices, history);
    if (!group || group.invoiceIds.length < 2) continue;
    const groupId = `MULTI:${tx.id}:${group.invoiceIds.join(":")}`;
    for (const invoiceId of group.invoiceIds) {
      const inv = availableInvoices.find(item => item.id === invoiceId)!;
      const candidate = scoreMatchCandidate(tx, inv, history, featureOptions)!;
      const reasons = ["This payment exactly covers the combined outstanding balances of several identity-supported invoices.", "Each invoice is a separate allocation leg in the same review group.", "Approve the suggestions individually; no balances change until approval."];
      proposals.push(proposal({
        transaction: tx, invoice: inv, rule: "MULTI_INVOICE_GROUP", amountMinor: inv.outstandingMinor,
        confidence: "MEDIUM", status: "SUGGESTED", reasons,
        evidence: { groupId, groupType: "ONE_PAYMENT_TO_MULTIPLE_INVOICES", groupInvoiceIds: group.invoiceIds.join(","), groupTotalMinor: group.totalMinor.toString(), candidateScore: candidate.score },
      }));
      groupedInvoiceIds.add(invoiceId);
    }
    groupedTransactionIds.add(tx.id);
    const index = transactionOutcomes.findIndex(x => x.transactionId === tx.id);
    if (index >= 0) transactionOutcomes[index] = outcome(tx.id, "SUGGESTED", "MULTI_INVOICE_GROUP", "The payment covers a grouped set of invoices; review each proposed allocation leg.", group.invoiceIds.length);
  }
  }

  // Probabilistic pass: score remaining candidates, then solve the competing one-to-one
  // assignments globally instead of greedily matching each payment in isolation.
  if (settings.probabilisticAssignmentEnabled) {
  const unresolvedIds = new Set(transactionOutcomes.filter(x => {
    if (x.outcome === "UNMATCHED" || x.outcome === "INSUFFICIENT_DATA") return true;
    if (x.outcome !== "AMBIGUOUS") return false;
    const prior = proposals.filter(p => p.transactionId === x.transactionId);
    return prior.length > 0 && prior.every(p => p.rule === "COMBINED_EVIDENCE");
  }).map(x => x.transactionId));
  const reservedByInvoice = new Map<string, bigint>();
  for (const p of proposals) {
    const status = transactionOutcomes.find(x => x.transactionId === p.transactionId);
    if (status?.outcome === "SUGGESTED") {
      reservedByInvoice.set(p.invoiceId, (reservedByInvoice.get(p.invoiceId) ?? 0n) + p.proposedAmountMinor);
    }
  }
  const advancedEdges: Array<{ transactionId: string; invoiceId: string; weight: number; candidate: NonNullable<ReturnType<typeof scoreMatchCandidate>> }> = [];
  for (const tx of transactions) {
    if (!unresolvedIds.has(tx.id) || tx.reviewRequiredReason || !isEligiblePayment(tx) || !isDateInPeriod(transactionDateOf(tx), input.period)) continue;
    for (const inv of invoices) {
      const alreadyReserved = reservedByInvoice.get(inv.id) ?? 0n;
      const availableOutstanding = inv.outstandingMinor - alreadyReserved;
      if (availableOutstanding <= 0n || inv.outstandingMinor <= 0n) continue;
      const candidate = scoreMatchCandidate(tx, { ...inv, outstandingMinor: availableOutstanding }, history, featureOptions);
      if (!candidate || candidate.score < settings.minimumProbabilisticScore) continue;
      advancedEdges.push({ transactionId: tx.id, invoiceId: inv.id, weight: candidate.score, candidate });
    }
  }
  const assignments = maximumWeightBipartiteMatching(advancedEdges);
  for (const edge of assignments) {
    const candidate = edge.candidate;
    // Replace deterministic multi-candidate suggestions with the globally optimal
    // one-to-one result. Exact-reference ambiguities are never overridden.
    for (let i = proposals.length - 1; i >= 0; i--) {
      if (proposals[i]?.transactionId === candidate.transaction.id && proposals[i]?.rule === "COMBINED_EVIDENCE") proposals.splice(i, 1);
    }
    const amount = txMin(candidate.transaction.availableMinor, candidate.invoice.outstandingMinor);
    const reasons = [
      "Probabilistic evidence scoring ranked this invoice as the best global one-to-one assignment.",
      `Reference similarity: ${candidate.features.referenceSimilarity.toFixed(2)}; name similarity: ${candidate.features.nameSimilarity.toFixed(2)}.`,
      `Phone agreement: ${candidate.features.phoneAgreement}; amount similarity: ${candidate.features.amountSimilarity.toFixed(2)}.`,
      candidate.features.historicalPayerAgreement ? "A previously approved payer-to-customer relationship supports this candidate." : "No historical payer relationship was supplied for this candidate.",
      "This is a review suggestion, not an allocation. Confirm it before posting.",
    ];
    proposals.push(proposal({
      transaction: candidate.transaction, invoice: candidate.invoice, rule: "PROBABILISTIC_EVIDENCE",
      amountMinor: amount, confidence: candidate.confidence, status: "SUGGESTED", reasons,
      evidence: {
        score: candidate.score, logLikelihoodRatio: candidate.logLikelihoodRatio,
        referenceSimilarity: candidate.features.referenceSimilarity, phoneAgreement: candidate.features.phoneAgreement,
        nameSimilarity: candidate.features.nameSimilarity, amountSimilarity: candidate.features.amountSimilarity,
        daysFromIssue: candidate.features.daysFromIssue, daysFromDue: candidate.features.daysFromDue,
        historicalPayerAgreement: candidate.features.historicalPayerAgreement,
        assignment: "MAXIMUM_WEIGHT_BIPARTITE",
      },
    }));
    const index = transactionOutcomes.findIndex(x => x.transactionId === candidate.transaction.id);
    if (index >= 0) transactionOutcomes[index] = outcome(candidate.transaction.id, "SUGGESTED", "PROBABILISTIC_EVIDENCE", reasons[0]!, 1);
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
    settings,
    anomalies: detectTransactionAnomalies(transactions),
    proposals,
    transactionOutcomes,
    unmatchedTransactions,
    unpaidInvoices,
    summary: { transactionCount: transactionOutcomes.filter((item) => item.outcome !== "EXCLUDED").length, invoiceCount: eligibleInvoiceCount, matchedCount, suggestedCount, unmatchedCount },
  };
}
