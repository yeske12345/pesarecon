export interface BankMatchEntry {
  id: string;
  transactionDate: string;
  narration: string;
  reference: string | null;
  debitMinor: string;
  creditMinor: string;
  classification: string;
  matchId: string | null;
  matchTargetType: "INVOICE" | "EXPENSE" | null;
  matchTargetLabel: string | null;
  matchStatus: "CONFIRMED" | "UNLINKED" | null;
}

export interface BankMatchInvoice {
  id: string;
  invoiceNumber: string;
  paymentReference: string | null;
  customerName: string | null;
  issueDate: string;
  dueDate: string | null;
  amountDueMinor: string;
  paidMinor: string;
  outstandingMinor: string;
}

export interface BankMatchExpense {
  id: string;
  expenseDate: string;
  supplier: string | null;
  description: string;
  amountMinor: string;
  status: "RECORDED" | "PAID";
}

export interface BankMatchSuggestion {
  bankEntryId: string;
  targetType: "INVOICE" | "EXPENSE";
  targetId: string;
  targetLabel: string;
  confidence: "REFERENCE_AND_AMOUNT" | "AMOUNT_AND_DATE";
  explanation: string;
}

function compact(value: string | null | undefined): string {
  return (value ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function containsReference(bankEntry: BankMatchEntry, candidates: Array<string | null>): boolean {
  const haystack = compact([bankEntry.reference, bankEntry.narration].filter(Boolean).join(" "));
  return candidates.some((candidate) => {
    const needle = compact(candidate);
    return needle.length >= 4 && haystack.includes(needle);
  });
}

function dayDifference(left: string, right: string): number {
  const a = Date.parse(left + "T00:00:00Z");
  const b = Date.parse(right + "T00:00:00Z");
  return Number.isFinite(a) && Number.isFinite(b)
    ? Math.abs(a - b) / 86_400_000
    : Number.POSITIVE_INFINITY;
}

/**
 * Creates human-review suggestions only. This function never creates a match,
 * allocates a payment, changes an invoice or marks an expense paid.
 */
export function suggestBankMatches(input: {
  bankEntries: BankMatchEntry[];
  invoices: BankMatchInvoice[];
  expenses: BankMatchExpense[];
}): BankMatchSuggestion[] {
  const suggestions: BankMatchSuggestion[] = [];

  for (const bank of input.bankEntries) {
    if (bank.matchStatus === "CONFIRMED") continue;
    const credit = BigInt(bank.creditMinor) > 0n;
    const debit = BigInt(bank.debitMinor) > 0n;
    if (credit === debit) continue;

    if (credit) {
      for (const invoice of input.invoices) {
        const hasReference = containsReference(bank, [invoice.paymentReference, invoice.invoiceNumber]);
        const amountAgrees = BigInt(bank.creditMinor) === BigInt(invoice.outstandingMinor);
        if (hasReference && amountAgrees) {
          suggestions.push({
            bankEntryId: bank.id,
            targetType: "INVOICE",
            targetId: invoice.id,
            targetLabel: invoice.invoiceNumber + (invoice.customerName ? " · " + invoice.customerName : ""),
            confidence: "REFERENCE_AND_AMOUNT",
            explanation: "Payment reference and exact outstanding amount agree. Accountant confirmation is still required.",
          });
        } else if (amountAgrees && (
          dayDifference(bank.transactionDate, invoice.dueDate ?? invoice.issueDate) <= 7
        )) {
          suggestions.push({
            bankEntryId: bank.id,
            targetType: "INVOICE",
            targetId: invoice.id,
            targetLabel: invoice.invoiceNumber + (invoice.customerName ? " · " + invoice.customerName : ""),
            confidence: "AMOUNT_AND_DATE",
            explanation: "Amount and date are compatible, but no exact reference proves the link. Review manually.",
          });
        }
      }
    }

    if (debit) {
      for (const expense of input.expenses) {
        const hasReference = containsReference(bank, [expense.supplier, expense.description]);
        const amountAgrees = BigInt(bank.debitMinor) === BigInt(expense.amountMinor);
        if (!amountAgrees) continue;
        if (hasReference) {
          suggestions.push({
            bankEntryId: bank.id,
            targetType: "EXPENSE",
            targetId: expense.id,
            targetLabel: (expense.supplier ?? expense.description) + " · " + expense.expenseDate,
            confidence: "REFERENCE_AND_AMOUNT",
            explanation: "Supplier or description reference and exact amount agree. Accountant confirmation is still required.",
          });
        } else if (dayDifference(bank.transactionDate, expense.expenseDate) <= 3) {
          suggestions.push({
            bankEntryId: bank.id,
            targetType: "EXPENSE",
            targetId: expense.id,
            targetLabel: (expense.supplier ?? expense.description) + " · " + expense.expenseDate,
            confidence: "AMOUNT_AND_DATE",
            explanation: "Amount and date are compatible, but no reference proves the link. Review manually.",
          });
        }
      }
    }
  }

  return suggestions;
}
