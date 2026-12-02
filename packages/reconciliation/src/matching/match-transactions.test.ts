import { describe, expect, it } from "vitest";
import { reconcileTransactions, type ReconciliationInvoice, type ReconciliationTransaction } from "../index.js";

const businessId = "business-1";
function transaction(overrides: Partial<ReconciliationTransaction> = {}): ReconciliationTransaction {
  return {
    id: "transaction-1", businessId, receiptCode: null, accountReference: null,
    amountMinor: 10_000n, availableMinor: 10_000n, currency: "KES", transactionType: "PAYMENT", direction: "CREDIT",
    transactionAt: "2026-11-10T08:00:00.000Z", transactionDate: "2026-11-10", payerPhone: "0712345678", payerName: "Jane Wanjiku",
    ...overrides,
  };
}
function invoice(overrides: Partial<ReconciliationInvoice> = {}): ReconciliationInvoice {
  return {
    id: "invoice-1", businessId, invoiceNumber: "INV-001", paymentReference: "REF-001", amountDueMinor: 10_000n,
    outstandingMinor: 10_000n, currency: "KES", status: "OPEN", customerName: "Jane Wanjiku", customerPhone: "254712345678",
    issueDate: "2026-11-01", dueDate: "2026-11-30", ...overrides,
  };
}

describe("deterministic reconciliation engine", () => {
  it("suggests a unique exact receipt-code match for explicit approval", () => {
    const result = reconcileTransactions({ businessId, transactions: [transaction({ receiptCode: " REF-001 " })], invoices: [invoice()] });
    expect(result.proposals).toHaveLength(1);
    expect(result.proposals[0]).toMatchObject({ invoiceId: "invoice-1", rule: "EXACT_RECEIPT_CODE", confidence: "HIGH", status: "SUGGESTED", proposedAmountMinor: 10_000n });
    expect(result.transactionOutcomes[0]).toMatchObject({ outcome: "SUGGESTED", reasonCode: "EXACT_RECEIPT_CODE" });
    expect(result.unpaidInvoices).toEqual([{ invoiceId: "invoice-1", outstandingMinor: 10_000n }]);
  });

  it("suggests a unique exact account-reference match for explicit approval", () => {
    const result = reconcileTransactions({ businessId, transactions: [transaction({ accountReference: "inv-001" })], invoices: [invoice()] });
    expect(result.proposals[0]).toMatchObject({ rule: "EXACT_REFERENCE", status: "SUGGESTED" });
    expect(result.transactionOutcomes[0]?.outcome).toBe("SUGGESTED");
  });

  it("never reconciles an ordinary outgoing Business Till disbursement against an invoice", () => {
    const result = reconcileTransactions({
      businessId,
      transactions: [transaction({ direction: "DEBIT", transactionType: "OTHER", receiptCode: "INV-001", accountReference: "INV-001" })],
      invoices: [invoice()],
    });
    expect(result.proposals).toEqual([]);
    expect(result.transactionOutcomes[0]).toMatchObject({ outcome: "EXCLUDED", reasonCode: "INELIGIBLE_TRANSACTION" });
  });

  it("excludes a payment flagged for unresolved reversal review", () => {
    const result = reconcileTransactions({ businessId, transactions: [transaction({ accountReference: "INV-001", reviewRequiredReason: "An unlinked reversal may belong to this payment." })], invoices: [invoice()] });
    expect(result.proposals).toEqual([]);
    expect(result.transactionOutcomes[0]).toMatchObject({ outcome: "EXCLUDED", reasonCode: "REVERSAL_REVIEW_REQUIRED" });
    expect(result.summary).toMatchObject({ transactionCount: 0, matchedCount: 0, suggestedCount: 0 });
    expect(result.unpaidInvoices).toEqual([{ invoiceId: "invoice-1", outstandingMinor: 10_000n }]);
  });

  it("keeps duplicate exact references ambiguous and suggestion-only", () => {
    const result = reconcileTransactions({ businessId, transactions: [transaction({ receiptCode: "REF-001" })], invoices: [invoice(), invoice({ id: "invoice-2", invoiceNumber: "INV-002" })] });
    expect(result.proposals).toHaveLength(2);
    expect(result.proposals.every((proposal) => proposal.status === "SUGGESTED")).toBe(true);
    expect(result.transactionOutcomes[0]).toMatchObject({ outcome: "AMBIGUOUS", proposedMatchCount: 2 });
  });

  it("treats conflicting exact receipt and account references as ambiguous", () => {
    const result = reconcileTransactions({ businessId, transactions: [transaction({ receiptCode: "REF-001", accountReference: "INV-002" })], invoices: [invoice(), invoice({ id: "invoice-2", invoiceNumber: "INV-002", paymentReference: "REF-002" })] });
    expect(result.proposals.map((proposal) => proposal.invoiceId).sort()).toEqual(["invoice-1", "invoice-2"]);
    expect(result.transactionOutcomes[0]).toMatchObject({ outcome: "AMBIGUOUS", reasonCode: "CONFLICTING_IDENTIFIERS" });
  });

  it("does not ignore an exact identifier conflict merely because one referenced invoice is already paid", () => {
    const result = reconcileTransactions({
      businessId,
      transactions: [transaction({ receiptCode: "REF-PAID", accountReference: "INV-OPEN" })],
      invoices: [
        invoice({ id: "paid-invoice", invoiceNumber: "INV-PAID", paymentReference: "REF-PAID", status: "PAID", outstandingMinor: 0n }),
        invoice({ id: "open-invoice", invoiceNumber: "INV-OPEN", paymentReference: null }),
      ],
    });
    expect(result.transactionOutcomes[0]).toMatchObject({ outcome: "AMBIGUOUS", reasonCode: "CONFLICTING_IDENTIFIERS" });
    expect(result.proposals).toHaveLength(1);
    expect(result.proposals[0]).toMatchObject({ invoiceId: "open-invoice", status: "SUGGESTED" });
    expect(result.proposals[0]?.explanation.reasons.join(" ")).toMatch(/different eligible invoice|conflicting/i);
  });

  it("flags an exact receipt that matches multiple invoices even when the account reference names one of them", () => {
    const result = reconcileTransactions({
      businessId,
      transactions: [transaction({ receiptCode: "REF-SHARED", accountReference: "INV-OPEN" })],
      invoices: [
        invoice({ id: "paid-invoice", invoiceNumber: "INV-PAID", paymentReference: "REF-SHARED", status: "PAID", outstandingMinor: 0n }),
        invoice({ id: "open-invoice", invoiceNumber: "INV-OPEN", paymentReference: "REF-SHARED" }),
      ],
    });
    expect(result.transactionOutcomes[0]).toMatchObject({ outcome: "AMBIGUOUS", reasonCode: "CONFLICTING_IDENTIFIERS" });
    expect(result.proposals).toHaveLength(1);
    expect(result.proposals[0]).toMatchObject({ invoiceId: "open-invoice", confidence: "LOW", status: "SUGGESTED" });
  });

  it("suggests combined evidence only when amount, payer phone and post-issue time agree", () => {
    const result = reconcileTransactions({ businessId, transactions: [transaction({ availableMinor: 5_000n, amountMinor: 5_000n })], invoices: [invoice({ outstandingMinor: 5_000n })] });
    expect(result.proposals[0]).toMatchObject({ rule: "COMBINED_EVIDENCE", confidence: "HIGH", status: "SUGGESTED", proposedAmountMinor: 5_000n });
    expect(result.transactionOutcomes[0]?.outcome).toBe("SUGGESTED");
  });

  it("reserves a combined-evidence invoice balance so another identical payment cannot claim it in the same run", () => {
    const result = reconcileTransactions({
      businessId,
      transactions: [
        transaction({ id: "payment-a", receiptCode: null, accountReference: null }),
        transaction({ id: "payment-b", receiptCode: null, accountReference: null, transactionAt: "2026-11-10T08:01:00.000Z" }),
      ],
      invoices: [invoice({ paymentReference: null })],
    });
    const invoiceProposals = result.proposals.filter((item) => item.invoiceId === "invoice-1");
    expect(invoiceProposals).toHaveLength(1);
    expect(invoiceProposals.reduce((sum, item) => sum + item.proposedAmountMinor, 0n)).toBeLessThanOrEqual(10_000n);
  });

  it("flags excess payment value in a combined-evidence proposal when the invoice is already partially settled", () => {
    const result = reconcileTransactions({
      businessId,
      transactions: [transaction({ receiptCode: null, accountReference: null, amountMinor: 10_000n, availableMinor: 10_000n })],
      invoices: [invoice({ paymentReference: null, amountDueMinor: 10_000n, outstandingMinor: 6_000n })],
    });
    expect(result.proposals[0]).toMatchObject({ rule: "COMBINED_EVIDENCE", proposedAmountMinor: 6_000n });
    expect(result.proposals[0]?.explanation.evidence.overpayment).toBe(true);
  });

  it("does not use combined evidence when the transaction predates the invoice", () => {
    const result = reconcileTransactions({ businessId, transactions: [transaction({ transactionDate: "2026-10-31" })], invoices: [invoice()] });
    expect(result.proposals).toEqual([]);
    expect(result.transactionOutcomes[0]).toMatchObject({ outcome: "UNMATCHED", reasonCode: "PAYMENT_BEFORE_INVOICE" });
  });

  it("suggests a partial exact payment without reducing projected outstanding before approval", () => {
    const result = reconcileTransactions({ businessId, transactions: [transaction({ receiptCode: "REF-001", amountMinor: 4_000n, availableMinor: 4_000n })], invoices: [invoice()] });
    expect(result.proposals[0]).toMatchObject({ status: "SUGGESTED", proposedAmountMinor: 4_000n });
    expect(result.unpaidInvoices).toEqual([{ invoiceId: "invoice-1", outstandingMinor: 10_000n }]);
  });

  it("supports multiple exact partial payments against one invoice in deterministic order", () => {
    const result = reconcileTransactions({ businessId, transactions: [
      transaction({ id: "tx-late", receiptCode: "REF-001", amountMinor: 6_000n, availableMinor: 6_000n, transactionDate: "2026-11-12" }),
      transaction({ id: "tx-early", receiptCode: "REF-001", amountMinor: 4_000n, availableMinor: 4_000n, transactionDate: "2026-11-11" }),
    ], invoices: [invoice()] });
    expect(result.proposals.map((proposal) => [proposal.transactionId, proposal.proposedAmountMinor])).toEqual([["tx-early", 4_000n], ["tx-late", 6_000n]]);
    expect(result.unpaidInvoices).toEqual([{ invoiceId: "invoice-1", outstandingMinor: 10_000n }]);
  });

  it("keeps overpayment proposals review-only and preserves the excess", () => {
    const result = reconcileTransactions({ businessId, transactions: [transaction({ receiptCode: "REF-001", amountMinor: 12_000n, availableMinor: 12_000n })], invoices: [invoice()] });
    expect(result.proposals[0]).toMatchObject({ status: "SUGGESTED", proposedAmountMinor: 10_000n });
    expect(result.transactionOutcomes[0]).toMatchObject({ outcome: "SUGGESTED", reasonCode: "OVERPAYMENT_REVIEW" });
    expect(result.unpaidInvoices).toEqual([{ invoiceId: "invoice-1", outstandingMinor: 10_000n }]);
  });

  it("does not match across currencies", () => {
    const result = reconcileTransactions({ businessId, transactions: [transaction({ receiptCode: "REF-001" })], invoices: [invoice({ currency: "USD" })] });
    expect(result.proposals).toEqual([]);
    expect(result.transactionOutcomes[0]).toMatchObject({ outcome: "UNMATCHED", reasonCode: "CURRENCY_MISMATCH" });
  });

  it("distinguishes insufficient evidence from a real no-match", () => {
    const insufficient = reconcileTransactions({ businessId, transactions: [transaction({ payerPhone: null, payerName: null, transactionAt: null, transactionDate: null })], invoices: [invoice()] });
    expect(insufficient.transactionOutcomes[0]?.outcome).toBe("INSUFFICIENT_DATA");
    const unmatched = reconcileTransactions({ businessId, transactions: [transaction({ payerPhone: "254799999999", payerName: "Unknown Payer" })], invoices: [invoice()] });
    expect(unmatched.transactionOutcomes[0]?.outcome).toBe("UNMATCHED");
  });


  it("uses fuzzy identity scoring and global assignment when exact references and phone are absent", () => {
    const result = reconcileTransactions({
      businessId,
      transactions: [transaction({ payerPhone: null, payerName: "Jon Kamau", receiptCode: null, accountReference: null })],
      invoices: [invoice({ customerPhone: null, customerName: "John Kamau" })],
    });
    expect(result.proposals[0]).toMatchObject({ invoiceId: "invoice-1", rule: "PROBABILISTIC_EVIDENCE", status: "SUGGESTED" });
    expect(result.proposals[0]?.explanation.evidence.assignment).toBe("MAXIMUM_WEIGHT_BIPARTITE");
  });


  it("uses global assignment to resolve competing fuzzy candidates across payments", () => {
    const result = reconcileTransactions({
      businessId,
      transactions: [
        transaction({ id: "tx-flexible", payerPhone: null, payerName: "Jon Kamau", availableMinor: 10_000n, amountMinor: 10_000n }),
        transaction({ id: "tx-specific", payerPhone: "0711111111", payerName: "Jane Njeri", availableMinor: 10_000n, amountMinor: 10_000n }),
      ],
      invoices: [
        invoice({ id: "invoice-john", invoiceNumber: "INV-J", paymentReference: null, customerName: "John Kamau", customerPhone: null }),
        invoice({ id: "invoice-jane", invoiceNumber: "INV-N", paymentReference: null, customerName: "Jane Njeri", customerPhone: "0711111111" }),
      ],
    });
    expect(result.proposals.map(p => [p.transactionId, p.invoiceId]).sort()).toEqual([
      ["tx-flexible", "invoice-john"], ["tx-specific", "invoice-jane"],
    ]);
  });


  it("proposes a grouped settlement when multiple identity-linked payments exactly cover one invoice", () => {
    const result = reconcileTransactions({
      businessId,
      transactions: [
        transaction({ id: "part-a", receiptCode: null, accountReference: null, amountMinor: 4_000n, availableMinor: 4_000n }),
        transaction({ id: "part-b", receiptCode: null, accountReference: null, amountMinor: 6_000n, availableMinor: 6_000n, transactionDate: "2026-11-11" }),
      ],
      invoices: [invoice()],
    });
    expect(result.proposals).toHaveLength(2);
    expect(result.proposals.every(p => p.rule === "SPLIT_PAYMENT_GROUP")).toBe(true);
    expect(result.proposals.every(p => p.explanation.evidence.groupTotalMinor === "10000")).toBe(true);
  });

  it("proposes one payment split across multiple identity-linked invoices", () => {
    const result = reconcileTransactions({
      businessId,
      transactions: [transaction({ receiptCode: null, accountReference: null })],
      invoices: [
        invoice({ id: "invoice-a", invoiceNumber: "INV-A", paymentReference: null, amountDueMinor: 4_000n, outstandingMinor: 4_000n }),
        invoice({ id: "invoice-b", invoiceNumber: "INV-B", paymentReference: null, amountDueMinor: 6_000n, outstandingMinor: 6_000n }),
      ],
    });
    expect(result.proposals).toHaveLength(2);
    expect(result.proposals.every(p => p.rule === "MULTI_INVOICE_GROUP")).toBe(true);
    expect(result.proposals.reduce((sum, p) => sum + p.proposedAmountMinor, 0n)).toBe(10_000n);
  });

  it("does not match fully paid or void invoices", () => {
    const paid = invoice({ status: "PAID", outstandingMinor: 0n });
    const voided = invoice({ id: "invoice-2", invoiceNumber: "INV-002", paymentReference: "REF-002", status: "VOID", outstandingMinor: 10_000n });
    const result = reconcileTransactions({ businessId, transactions: [transaction({ receiptCode: "REF-001" }), transaction({ id: "tx-2", receiptCode: "REF-002" })], invoices: [paid, voided] });
    expect(result.proposals).toEqual([]);
    expect(result.transactionOutcomes.every((outcome) => outcome.outcome === "UNMATCHED")).toBe(true);
  });

  it("reserves an overpaid invoice balance against later fuzzy suggestions", () => {
    const result = reconcileTransactions({
      businessId,
      transactions: [
        transaction({ id: "tx-overpaid", receiptCode: "REF-001", amountMinor: 12_000n, availableMinor: 12_000n }),
        transaction({ id: "tx-fuzzy", receiptCode: null, accountReference: null, payerPhone: null, payerName: "Jane Wanjiku", amountMinor: 10_000n, availableMinor: 10_000n }),
      ],
      invoices: [invoice({ customerPhone: null })],
    });
    expect(result.proposals.filter(p => p.invoiceId === "invoice-1")).toHaveLength(1);
    expect(result.proposals[0]).toMatchObject({ transactionId: "tx-overpaid", proposedAmountMinor: 10_000n });
  });

  it("rejects cross-business inputs instead of silently matching them", () => {
    expect(() => reconcileTransactions({ businessId, transactions: [transaction({ businessId: "other-business" })], invoices: [invoice()] })).toThrow(/same business/i);
    expect(() => reconcileTransactions({ businessId, transactions: [transaction()], invoices: [invoice({ businessId: "other-business" })] })).toThrow(/same business/i);
  });
});
