import { describe, expect, it } from "vitest";
import {
  reconcileTransactions,
  resolveReconciliationSettings,
  normalizeAlias,
  normalizeReferenceForEvidence,
  type ReconciliationInvoice,
  type ReconciliationTransaction,
} from "../index.js";

const businessId = "business-1";
function transaction(overrides: Partial<ReconciliationTransaction> = {}): ReconciliationTransaction {
  return {
    id: "transaction-1", businessId, receiptCode: null, accountReference: null,
    amountMinor: 10_000n, availableMinor: 10_000n, currency: "KES", transactionType: "PAYMENT", direction: "CREDIT",
    transactionAt: "2026-11-10T08:00:00.000Z", transactionDate: "2026-11-10", payerPhone: "0712345678", payerName: "J. Wanjiku Traders",
    ...overrides,
  };
}
function invoice(overrides: Partial<ReconciliationInvoice> = {}): ReconciliationInvoice {
  return {
    id: "invoice-1", businessId, invoiceNumber: "INV-001", paymentReference: "REF-001", amountDueMinor: 10_000n,
    outstandingMinor: 10_000n, currency: "KES", status: "OPEN", customerName: "Jane Wanjiku", customerPhone: "254712345678",
    customerAliases: ["J Wanjiku Traders"], issueDate: "2026-11-01", dueDate: "2026-11-30", ...overrides,
  };
}

describe("per-business reconciliation settings", () => {
  it("defaults preserve the previous safe behaviour and are echoed in the result", () => {
    const result = reconcileTransactions({ businessId, transactions: [transaction({ accountReference: "REF-001" })], invoices: [invoice()] });
    expect(result.settings).toEqual({
      aliasEvidenceEnabled: true,
      referenceNormalisationEnabled: false,
      historicalPayerEvidenceEnabled: true,
      groupedSettlementsEnabled: true,
      probabilisticAssignmentEnabled: true,
      minimumProbabilisticScore: 0.65,
    });
    expect(result.proposals[0]).toMatchObject({ rule: "EXACT_REFERENCE", status: "SUGGESTED" });
  });

  it("refuses probabilistic thresholds below the safe floor", () => {
    expect(() => resolveReconciliationSettings({ minimumProbabilisticScore: 0.5 })).toThrow(RangeError);
    expect(() => resolveReconciliationSettings({ minimumProbabilisticScore: 0.99 })).toThrow(RangeError);
    expect(resolveReconciliationSettings({ minimumProbabilisticScore: 0.8 }).minimumProbabilisticScore).toBe(0.8);
  });

  it("disabling the probabilistic pass removes probabilistic proposals only", () => {
    const input = {
      businessId,
      transactions: [transaction({ payerPhone: null, payerName: "Jon Kamau", receiptCode: null, accountReference: null })],
      invoices: [invoice({ customerPhone: null, customerName: "John Kamau" })],
    };
    const withPass = reconcileTransactions(input);
    const withoutPass = reconcileTransactions({ ...input, settings: { probabilisticAssignmentEnabled: false } });
    expect(withPass.proposals.some((proposal) => proposal.rule === "PROBABILISTIC_EVIDENCE")).toBe(true);
    expect(withoutPass.proposals.some((proposal) => proposal.rule === "PROBABILISTIC_EVIDENCE")).toBe(false);
    expect(withoutPass.proposals.every((proposal) => proposal.status === "SUGGESTED")).toBe(true);
    expect(withoutPass.transactionOutcomes[0]?.outcome).toBe("INSUFFICIENT_DATA");
  });

  it("uses aliases only as supporting evidence on combined-evidence candidates", () => {
    const result = reconcileTransactions({ businessId, transactions: [transaction()], invoices: [invoice()] });
    const proposal = result.proposals.find((item) => item.rule === "COMBINED_EVIDENCE");
    expect(proposal).toBeDefined();
    expect(proposal?.status).toBe("SUGGESTED");
    expect(proposal?.explanation.evidence.customerAliasMatch).toBe(true);
    expect(proposal?.explanation.reasons.join(" ")).toContain("supporting evidence only");

    const disabled = reconcileTransactions({
      businessId, transactions: [transaction()], invoices: [invoice()],
      settings: { aliasEvidenceEnabled: false },
    });
    const disabledProposal = disabled.proposals.find((item) => item.rule === "COMBINED_EVIDENCE");
    expect(disabledProposal?.explanation.evidence.customerAliasMatch).toBe(false);
  });

  it("never turns an alias into an exact receipt-code match", () => {
    // The payer reference equals the alias but shares no stored invoice
    // reference; without phone evidence there must be no exact proposal.
    const result = reconcileTransactions({
      businessId,
      transactions: [transaction({ accountReference: "J Wanjiku Traders", payerPhone: null })],
      invoices: [invoice()],
    });
    expect(result.proposals.some((proposal) => proposal.rule === "EXACT_RECEIPT_CODE" || proposal.rule === "EXACT_REFERENCE")).toBe(false);
    expect(result.proposals.every((proposal) => proposal.status === "SUGGESTED")).toBe(true);
  });

  it("normalises references for evidence without changing exact matching", () => {
    expect(normalizeReferenceForEvidence("INV-001")).toBe("001");
    expect(normalizeReferenceForEvidence("inv 001")).toBe("001");
    expect(normalizeReferenceForEvidence("REF-001")).toBe("001");
    expect(normalizeAlias("  j   wanjiku ")).toBe("J WANJIKU");
    expect(normalizeAlias("")).toBeNull();

    // "INV-001" is already an exact stored reference; the enhanced form must
    // not create an exact match from a merely similar receipt code.
    const result = reconcileTransactions({
      businessId,
      transactions: [transaction({ receiptCode: "INV001", payerPhone: null })],
      invoices: [invoice({ invoiceNumber: "INV-001", paymentReference: null })],
      settings: { referenceNormalisationEnabled: true },
    });
    expect(result.proposals.some((proposal) => proposal.rule === "EXACT_RECEIPT_CODE")).toBe(false);
  });
});
