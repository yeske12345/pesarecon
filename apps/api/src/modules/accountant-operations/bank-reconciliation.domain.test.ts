import { describe, expect, it } from "vitest";
import { suggestBankMatches, type BankMatchEntry, type BankMatchExpense, type BankMatchInvoice } from "./bank-reconciliation.domain.js";

const bank=(overrides:Partial<BankMatchEntry>={}):BankMatchEntry=>({
  id:"11111111-1111-4111-8111-111111111111",
  transactionDate:"2026-11-30",narration:"Payment INV-2026-0042",
  reference:"INV-2026-0042",debitMinor:"0",creditMinor:"125000",
  classification:"UNCLASSIFIED",matchId:null,matchTargetType:null,matchTargetLabel:null,matchStatus:null,
  ...overrides,
});
const invoice=(overrides:Partial<BankMatchInvoice>={}):BankMatchInvoice=>({
  id:"22222222-2222-4222-8222-222222222222",invoiceNumber:"INV-2026-0042",
  paymentReference:"INV-2026-0042",customerName:"Sample Customer",issueDate:"2026-11-01",
  dueDate:"2026-11-30",amountDueMinor:"125000",paidMinor:"0",outstandingMinor:"125000",...overrides,
});
const expense=(overrides:Partial<BankMatchExpense>={}):BankMatchExpense=>({
  id:"33333333-3333-4333-8333-333333333333",expenseDate:"2026-11-29",
  supplier:"ABC Stationers",description:"Office supplies",amountMinor:"45000",status:"RECORDED",...overrides,
});

describe("bank reconciliation suggestions",()=>{
  it("suggests exact reference and amount matches for bank credits to invoices",()=>{
    const suggestions=suggestBankMatches({bankEntries:[bank()],invoices:[invoice()],expenses:[]});
    expect(suggestions).toHaveLength(1);
    expect(suggestions[0]).toMatchObject({targetType:"INVOICE",confidence:"REFERENCE_AND_AMOUNT"});
  });
  it("never suggests a debit as a customer receipt or a credit as an expense",()=>{
    const debit=bank({debitMinor:"45000",creditMinor:"0",reference:"ABCSTATIONERS",narration:"ABC Stationers"});
    const credit=bank({debitMinor:"0",creditMinor:"45000",reference:"ABCSTATIONERS",narration:"ABC Stationers"});
    expect(suggestBankMatches({bankEntries:[debit],invoices:[invoice({outstandingMinor:"45000"})],expenses:[]})).toHaveLength(0);
    expect(suggestBankMatches({bankEntries:[credit],invoices:[],expenses:[expense({amountMinor:"45000"})]})).toHaveLength(0);
  });
  it("suggests weak amount-and-date matches for review, never as exact",()=>{
    const suggestions=suggestBankMatches({
      bankEntries:[bank({reference:null,narration:"Cash deposit",creditMinor:"125000"})],
      invoices:[invoice({paymentReference:null,invoiceNumber:"INVOICE-1234"})],expenses:[],
    });
    expect(suggestions).toHaveLength(1);
    expect(suggestions[0]?.confidence).toBe("AMOUNT_AND_DATE");
    expect(suggestions[0]?.explanation).toContain("Review manually");
  });
  it("does not suggest entries already actively matched",()=>{
    expect(suggestBankMatches({
      bankEntries:[bank({matchStatus:"CONFIRMED"})],invoices:[invoice()],expenses:[],
    })).toHaveLength(0);
  });
  it("keeps exact amount arithmetic in minor units",()=>{
    expect(suggestBankMatches({
      bankEntries:[bank({creditMinor:"125001"})],invoices:[invoice()],expenses:[],
    })).toHaveLength(0);
  });
});
