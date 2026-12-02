import { describe, expect, it } from "vitest";
import {
  detectTransactionAnomalies, findExactSubsetSum, jaroWinkler,
  maximumWeightBipartiteMatching, scoreMatchCandidate, tokenJaccard,
  type HistoricalPayerRelationship, findSplitPaymentGroup, findMultiInvoicePaymentGroup,
} from "../index.js";
import type { ReconciliationInvoice, ReconciliationTransaction } from "../index.js";

const tx = (overrides: Partial<ReconciliationTransaction> = {}): ReconciliationTransaction => ({
  id: "tx-1", businessId: "b1", receiptCode: null, accountReference: null,
  amountMinor: 10_000n, availableMinor: 10_000n, currency: "KES",
  transactionType: "PAYMENT", direction: "CREDIT", transactionAt: "2026-11-10T10:00:00Z",
  transactionDate: "2026-11-10", payerPhone: "0712345678", payerName: "Jon Kamau", ...overrides,
});
const inv = (overrides: Partial<ReconciliationInvoice> = {}): ReconciliationInvoice => ({
  id: "inv-1", businessId: "b1", invoiceNumber: "INV-1", paymentReference: null,
  amountDueMinor: 10_000n, outstandingMinor: 10_000n, currency: "KES", status: "OPEN",
  customerName: "John Kamau", customerPhone: "254712345678", issueDate: "2026-11-01", dueDate: "2026-11-30", ...overrides,
});

describe("advanced reconciliation algorithms", () => {
  it("uses Jaro-Winkler and token similarity for spelling and word-order variations", () => {
    expect(jaroWinkler("martha", "marhta")).toBeGreaterThan(0.9);
    expect(tokenJaccard("John Kamau", "Kamau John")).toBe(1);
  });

  it("scores a fuzzy customer name without penalising missing reference evidence", () => {
    const candidate = scoreMatchCandidate(tx({ payerPhone: null }), inv({ customerPhone: null }));
    expect(candidate).not.toBeNull();
    expect(candidate!.features.nameSimilarity).toBeGreaterThan(0.8);
    expect(candidate!.features.referencePresent).toBe(false);
  });

  it("does not treat a shared generated reference suffix as identity", () => {
    const candidate = scoreMatchCandidate(
      tx({ receiptCode: "QA-SPLIT-AB12CD34", accountReference: null, payerPhone: null, payerName: "Split Customer" }),
      inv({ paymentReference: "REF-PART-AB12CD34", customerPhone: null, customerName: "Acceptance Customer" }),
    );
    expect(candidate).toBeNull();
  });

  it("uses prior approved payer relationships as supporting evidence", () => {
    const history: HistoricalPayerRelationship[] = [{ businessId: "b1", payerPhone: "0712345678", customerPhone: "254712345678", successfulPayments: 4 }];
    const candidate = scoreMatchCandidate(tx(), inv(), history);
    expect(candidate?.features.historicalPayerAgreement).toBe(true);
  });

  it("finds a globally optimal one-to-one assignment rather than greedy local choices", () => {
    const result = maximumWeightBipartiteMatching([
      { transactionId: "t1", invoiceId: "i1", weight: 0.90 },
      { transactionId: "t1", invoiceId: "i2", weight: 0.80 },
      { transactionId: "t2", invoiceId: "i1", weight: 0.85 },
      { transactionId: "t2", invoiceId: "i2", weight: 0.10 },
    ]);
    expect(result.map(x => [x.transactionId, x.invoiceId])).toEqual([["t1", "i2"], ["t2", "i1"]]);
    expect(result.reduce((sum, x) => sum + x.weight, 0)).toBeCloseTo(1.65);
  });

  it("solves bounded subset-sum for grouped partial payments", () => {
    expect(findExactSubsetSum([{ value: 300n, item: "a" }, { value: 400n, item: "b" }, { value: 600n, item: "c" }], 1_000n)).toEqual(["b", "c"]);
  });


  it("groups multiple partial payments to settle one invoice and one payment across invoices", () => {
    const split = findSplitPaymentGroup([
      tx({ id: "p1", availableMinor: 4_000n, amountMinor: 4_000n }),
      tx({ id: "p2", availableMinor: 6_000n, amountMinor: 6_000n }),
    ], inv());
    expect(split?.transactionIds).toEqual(["p1", "p2"]);
    expect(split?.totalMinor).toBe(10_000n);
    const multi = findMultiInvoicePaymentGroup(tx(), [
      inv({ id: "i1", outstandingMinor: 4_000n }),
      inv({ id: "i2", invoiceNumber: "INV-2", outstandingMinor: 6_000n }),
    ]);
    expect(multi?.invoiceIds).toEqual(["i1", "i2"]);
  });

  it("flags duplicate receipts and payer-name changes without changing transaction state", () => {
    const result = detectTransactionAnomalies([
      tx({ id: "a", receiptCode: "ABC-1", payerName: "John Kamau" }),
      tx({ id: "b", receiptCode: "ABC-1", payerName: "Jane Kamau" }),
    ]);
    expect(result.some(x => x.code === "POSSIBLE_DUPLICATE" && x.transactionId === "b")).toBe(true);
    expect(result.some(x => x.code === "PAYER_CHANGED" && x.transactionId === "b")).toBe(true);
  });
});
