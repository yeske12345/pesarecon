import { describe, expect, it } from "vitest";
import { reconcileTransactions, type ReconciliationInvoice, type ReconciliationTransaction } from "../index.js";

const BUSINESS = "benchmark-business";
const DAY = "2026-11-12";
type Scenario = "EXACT_REFERENCE" | "PHONE_AMOUNT" | "FUZZY_NAME" | "HISTORICAL_PAYER" | "HARD_NEGATIVE";
interface Case {
  transaction: ReconciliationTransaction;
  invoice: ReconciliationInvoice;
  expected: boolean;
  scenario: Scenario;
}

function makeCase(index: number, scenario: Scenario): Case {
  const suffix = String(index).padStart(4, "0");
  const amount = BigInt(12_000 + index * 137);
  const invoice: ReconciliationInvoice = {
    id: `inv-${suffix}`, businessId: BUSINESS, invoiceNumber: `INV-${suffix}`,
    paymentReference: scenario === "EXACT_REFERENCE" ? `REF-${suffix}` : null,
    amountDueMinor: amount, outstandingMinor: amount, currency: "KES", status: "OPEN",
    customerName: scenario === "FUZZY_NAME" ? `Jane Wanjiku ${suffix}` :
      scenario === "HISTORICAL_PAYER" ? `Account Holder ${suffix}` :
      scenario === "HARD_NEGATIVE" ? `Unrelated Customer ${suffix}` : `Peter Mwangi ${suffix}`,
    customerPhone: scenario === "HISTORICAL_PAYER" ? `254700${suffix}` :
      scenario === "FUZZY_NAME" ? null : scenario === "HARD_NEGATIVE" && index < 410 ? null :
      scenario === "HARD_NEGATIVE" ? `254711${suffix}` : `254722${suffix}`,
    issueDate: "2026-11-01", dueDate: "2026-11-30",
  };
  const collisionTarget = scenario === "HARD_NEGATIVE" && index < 410 ? 200 + (index - 400) : null;
  const collisionAmount = collisionTarget === null ? amount : BigInt(Math.floor((12_000 + collisionTarget * 137) * 0.95));
  const transaction: ReconciliationTransaction = {
    id: `tx-${suffix}`, businessId: BUSINESS,
    receiptCode: scenario === "EXACT_REFERENCE" ? `REF-${suffix}` : null,
    accountReference: null, amountMinor: collisionAmount, availableMinor: collisionAmount, currency: "KES",
    transactionType: "PAYMENT", direction: "CREDIT", transactionAt: `${DAY}T10:00:00.000Z`, transactionDate: DAY,
    payerPhone: scenario === "HISTORICAL_PAYER" ? `071900${suffix}` :
      scenario === "FUZZY_NAME" || (scenario === "HARD_NEGATIVE" && index < 410) ? null :
      scenario === "HARD_NEGATIVE" ? `071800${suffix}` : `0722${suffix}`,
    payerName: scenario === "FUZZY_NAME" ? `Jnae Wanjiku ${suffix}` :
      scenario === "HISTORICAL_PAYER" ? `Cash Payer ${suffix}` :
      scenario === "HARD_NEGATIVE" && index < 410 ? `Jnae Wanjiku ${String(collisionTarget).padStart(4, "0")}` :
      scenario === "HARD_NEGATIVE" ? `Completely Different ${suffix}` : `Peter Mwangi ${suffix}`,
  };
  return { transaction, invoice, expected: scenario !== "HARD_NEGATIVE", scenario };
}

describe("synthetic Kenyan M-Pesa reconciliation benchmark", () => {
  it("measures advanced matcher against the former deterministic rules on a labelled dataset", () => {
    const cases: Case[] = [
      ...Array.from({ length: 30 }, (_, i) => makeCase(i, "EXACT_REFERENCE")),
      ...Array.from({ length: 30 }, (_, i) => makeCase(100 + i, "PHONE_AMOUNT")),
      ...Array.from({ length: 25 }, (_, i) => makeCase(200 + i, "FUZZY_NAME")),
      ...Array.from({ length: 25 }, (_, i) => makeCase(300 + i, "HISTORICAL_PAYER")),
      ...Array.from({ length: 30 }, (_, i) => makeCase(400 + i, "HARD_NEGATIVE")),
    ];
    const truth = new Map(cases.map(c => [c.transaction.id, c.expected ? c.invoice.id : null]));
    const history = cases.filter(c => c.scenario === "HISTORICAL_PAYER").map(c => ({
      payerPhone: c.transaction.payerPhone!, customerPhone: c.invoice.customerPhone!,
      businessId: BUSINESS, successfulPayments: 2,
    }));
    const result = reconcileTransactions({
      businessId: BUSINESS,
      transactions: cases.map(c => c.transaction),
      invoices: cases.map(c => c.invoice),
      historicalPayerEvidence: history,
      period: { startDate: "2026-11-01", endDate: "2026-11-30" },
    });

    const predicted = new Map<string, string>();
    for (const p of result.proposals) {
      if (p.status === "SUGGESTED" && !predicted.has(p.transactionId)) predicted.set(p.transactionId, p.invoiceId);
    }
    const truePositive = [...predicted].filter(([tx, invoice]) => truth.get(tx) === invoice).length;
    const falsePositive = predicted.size - truePositive;
    const falseNegative = [...truth].filter(([tx, invoice]) => invoice !== null && predicted.get(tx) !== invoice).length;
    const precision = truePositive / Math.max(1, predicted.size);
    const recall = truePositive / [...truth.values()].filter(Boolean).length;
    const f1 = 2 * precision * recall / Math.max(0.000001, precision + recall);

    // Previous matcher: exact reference, or exact normalized payer/customer phone + exact amount + post-issue date.
    const baseline = new Map<string, string>();
    for (const c of cases) {
      const tx = c.transaction, inv = c.invoice;
      if (tx.receiptCode && tx.receiptCode.trim().toUpperCase() === inv.paymentReference?.toUpperCase()) baseline.set(tx.id, inv.id);
      else if (tx.payerPhone && inv.customerPhone && tx.payerPhone.replace(/^0/, "254") === inv.customerPhone &&
        tx.availableMinor === inv.outstandingMinor && tx.transactionDate! >= inv.issueDate) baseline.set(tx.id, inv.id);
    }
    const baselineCorrect = [...baseline].filter(([tx, invoice]) => truth.get(tx) === invoice).length;
    const baselinePrecision = baselineCorrect / Math.max(1, baseline.size);
    const baselineRecall = baselineCorrect / [...truth.values()].filter(Boolean).length;

    console.log("\nUJUMU SYNTHETIC BENCHMARK");
    console.log(JSON.stringify({
      dataset: { transactions: cases.length, invoices: cases.length, trueMatches: 110, hardNegatives: 30 },
      previousRules: { suggestions: baseline.size, correct: baselineCorrect, precision: Number(baselinePrecision.toFixed(3)), recall: Number(baselineRecall.toFixed(3)) },
      advancedEngine: { suggestions: predicted.size, correct: truePositive, falsePositives: falsePositive, falseNegatives: falseNegative, precision: Number(precision.toFixed(3)), recall: Number(recall.toFixed(3)), f1: Number(f1.toFixed(3)) },
      byScenario: Object.fromEntries(["EXACT_REFERENCE", "PHONE_AMOUNT", "FUZZY_NAME", "HISTORICAL_PAYER", "HARD_NEGATIVE"].map(s => {
        const group = cases.filter(c => c.scenario === s);
        const found = group.filter(c => predicted.get(c.transaction.id) === c.invoice.id).length;
        return [s, { total: group.length, correctlyMatched: found }];
      })),
    }, null, 2));

    expect(falsePositive).toBe(0);
    expect(recall).toBeGreaterThan(baselineRecall);
  });
});
