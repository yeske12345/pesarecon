import { describe, expect, it } from "vitest";
import {
  calculateCloseReadiness,
  reconcileBankSettlementsToMpesa,
  parseAccountantImport,
  reconcileEtimsToBank,
  type BankEvidenceForMatch,
  type EtimsEvidenceForMatch,
} from "./accountant-operations.domain.js";

const limits = { maxRows: 1000, maxColumns: 40, maxExpandedBytes: 5 * 1024 * 1024 };
const bankCsv = [
  "Account Name: Sample Client Business Account",
  "Account Number: 0110000000123",
  "Currency: KES",
  "Statement Period: 01/11/2026 to 15/11/2026",
  "Date,Value Date,Narration,Reference,Debit,Credit,Running Balance",
  "02/11/2026,02/11/2026,MPESA PAYBILL SETTLEMENT 522522,MPB-20261102-01,,11600.00,111600.00",
  "03/11/2026,03/11/2026,IFT TO RIFT VALLEY WHOLESALERS,FT-882910,20880.00,,90720.00",
  "06/11/2026,06/11/2026,MPESA TILL SWEEP 789123,SWP-20261106-04,,29000.00,119720.00",
  "09/11/2026,09/11/2026,UNIDENTIFIED CASH DEPOSIT AT BRANCH,DEP-441209,,8500.00,128220.00",
  "10/11/2026,10/11/2026,MONTHLY BANK LEDGER FEE,FEE-202611,1250.00,,126970.00",
].join("\n");

const salesCsv = [
  "Invoice Date,Invoice Number,CU Invoice Number,Buyer PIN,Buyer Name,Item Description,Taxable Amount,VAT Amount,Total Amount,Transaction Type",
  "02/11/2026,INV-1001,KRAMW001202600001,P051000001A,Amani Hardware Ltd,Cement and steel fittings,10000.00,1600.00,11600.00,Sale",
  "04/11/2026,INV-1002,KRAMW001202600002,,Walk-in Customer,General retail supply,4500.00,720.00,5220.00,Sale",
  "06/11/2026,INV-1003,KRAMW001202600003,P051000002B,Boma Grocers Ltd,Packaging supplies,25000.00,4000.00,29000.00,Sale",
  "08/11/2026,CN-1003,KRAMW001202600004,P051000002B,Boma Grocers Ltd,Returned packaging credit,5000.00,800.00,5800.00,Credit Note",
].join("\n");

const purchasesCsv = [
  "Invoice Date,Invoice Number,CU Invoice Number,Supplier PIN,Supplier Name,Supply Description,Taxable Amount,VAT Amount,Total Amount",
  "03/11/2026,SUP-881,KRAMW009202600011,P051000003C,Rift Valley Wholesalers,Wholesale stock items,18000.00,2880.00,20880.00",
  "07/11/2026,SUP-904,KRAMW009202600012,P051000004D,Nairobi Office Supplies,Printer toner and paper,6000.00,960.00,6960.00",
].join("\n");

describe("accountant operations import domain", () => {
  it("detects bank headings after Kenyan statement metadata and validates running balances", async () => {
    const result = await parseAccountantImport(Buffer.from(bankCsv), "bank.csv", "BANK_STATEMENT", limits);
    expect(result.metadata).toMatchObject({
      "account name": "Sample Client Business Account",
      "account number": "0110000000123",
      currency: "KES",
      "statement period": "01/11/2026 to 15/11/2026",
    });
    expect(result.rows).toHaveLength(5);
    expect(result.rows.every((row) => row.status === "VALID")).toBe(true);
    expect(result.balanceSummary).toMatchObject({
      openingBalanceMinor: "10000000",
      closingBalanceMinor: "12697000",
      mismatchRows: [],
    });
    expect(result.rows[0]?.normalizedData).toMatchObject({
      transactionDate: "2026-11-02",
      creditMinor: "1160000",
      debitMinor: "0",
      classification: "MPESA_SETTLEMENT",
    });
    expect(result.rows[1]?.normalizedData).toMatchObject({
      debitMinor: "2088000",
      creditMinor: "0",
      classification: "SUPPLIER_PAYMENT",
    });
    expect(result.rows[4]?.normalizedData).toMatchObject({ classification: "BANK_FEE" });
  });

  it("keeps a bank balance mismatch visible instead of silently accepting it", async () => {
    const broken = bankCsv.replace("90720.00", "90721.00");
    const result = await parseAccountantImport(Buffer.from(broken), "bank.csv", "BANK_STATEMENT", limits);
    expect(result.balanceSummary?.mismatchRows).toEqual([7, 8]);
    expect(result.balanceSummary?.warnings).toHaveLength(1);
  });

  it("normalizes eTIMS sales including walk-in buyer PIN and credit notes", async () => {
    const result = await parseAccountantImport(Buffer.from(salesCsv), "sales.csv", "ETIMS_SALES", limits);
    expect(result.rows).toHaveLength(4);
    expect(result.rows[0]?.normalizedData).toMatchObject({
      reportType: "SALES", transactionType: "SALE", invoiceDate: "2026-11-02",
      totalMinor: "1160000", counterpartyPin: "P051000001A",
    });
    expect(result.rows[1]?.normalizedData).toMatchObject({ counterpartyPin: null, counterpartyName: "Walk-in Customer" });
    expect(result.rows[3]?.normalizedData).toMatchObject({ transactionType: "CREDIT_NOTE", totalMinor: "580000" });
  });

  it("normalizes eTIMS purchases using supplier aliases", async () => {
    const result = await parseAccountantImport(Buffer.from(purchasesCsv), "purchases.csv", "ETIMS_PURCHASES", limits);
    expect(result.rows).toHaveLength(2);
    expect(result.rows[0]?.normalizedData).toMatchObject({
      reportType: "PURCHASES", transactionType: "PURCHASE", counterpartyPin: "P051000003C",
      totalMinor: "2088000",
    });
  });

  it("retains amount inconsistencies as reviewable evidence", async () => {
    const mismatched = salesCsv.replace("11600.00,Sale", "11601.00,Sale");
    const result = await parseAccountantImport(Buffer.from(mismatched), "sales.csv", "ETIMS_SALES", limits);
    expect(result.rows[0]?.status).toBe("VALID");
    expect(result.rows[0]?.issues).toContainEqual(expect.objectContaining({ code: "TOTAL_MISMATCH" }));
    expect(result.rows[0]?.normalizedData).toMatchObject({ totalsDifferenceMinor: "100" });
  });

  it("rejects both-sided debit/credit rows and duplicate source rows", async () => {
    const invalid = bankCsv.replace("1250.00,,126970.00", "1250.00,20.00,126970.00");
    const result = await parseAccountantImport(Buffer.from(invalid), "bank.csv", "BANK_STATEMENT", limits);
    expect(result.rows[4]?.status).toBe("REJECTED");
    expect(result.rows[4]?.issues[0]?.code).toBe("BOTH_DIRECTIONS");
  });
});

describe("eTIMS to bank evidence matching", () => {
  const bank: BankEvidenceForMatch[] = [
    { id: "sweep", transactionDate: "2026-11-02", narration: "MPESA PAYBILL SETTLEMENT 522522", reference: "MPB-20261102-01", debitMinor: "0", creditMinor: "1160000", classification: "MPESA_SETTLEMENT" },
    { id: "cash", transactionDate: "2026-11-02", narration: "CUSTOMER CASH DEPOSIT", reference: "DEP-1001", debitMinor: "0", creditMinor: "1160000", classification: "CUSTOMER_RECEIPT" },
    { id: "supplier", transactionDate: "2026-11-03", narration: "IFT TO RIFT VALLEY WHOLESALERS", reference: "FT-882910", debitMinor: "2088000", creditMinor: "0", classification: "SUPPLIER_PAYMENT" },
  ];
  const records: EtimsEvidenceForMatch[] = [
    { id: "sale", reportType: "SALES", transactionType: "SALE", invoiceDate: "2026-11-02", invoiceNumber: "INV-1001", cuInvoiceNumber: "KRAMW001202600001", totalMinor: "1160000" },
    { id: "purchase", reportType: "PURCHASES", transactionType: "PURCHASE", invoiceDate: "2026-11-03", invoiceNumber: "SUP-881", cuInvoiceNumber: "KRAMW009202600011", totalMinor: "2088000" },
    { id: "credit", reportType: "SALES", transactionType: "CREDIT_NOTE", invoiceDate: "2026-11-08", invoiceNumber: "CN-1003", cuInvoiceNumber: "KRAMW001202600004", totalMinor: "580000" },
  ];
  it("does not count an M-Pesa bank sweep as a second customer receipt", () => {
    const findings = reconcileEtimsToBank([bank[0]!], [records[0]!]);
    expect(findings[0]?.status).toBe("NO_BANK_MATCH");
  });
  it("keeps amount/date-only links as suggestions, never confirmed matches", () => {
    const findings = reconcileEtimsToBank([bank[1]!], [records[0]!]);
    expect(findings[0]?.status).toBe("AMOUNT_DATE_CANDIDATE");
    expect(findings[0]?.explanation).toContain("only a review suggestion");
  });
  it("marks the purchase amount/date as a candidate and credit notes as non-cash adjustments", () => {
    const findings = reconcileEtimsToBank(bank, records);
    expect(findings[1]?.status).toBe("AMOUNT_DATE_CANDIDATE");
    expect(findings[2]?.status).toBe("CREDIT_NOTE_NO_PAYMENT_EXPECTED");
  });
  it("does not match a bank fee to a supplier purchase invoice", () => {
    const bankFee:BankEvidenceForMatch={id:"fee",transactionDate:"2026-11-07",narration:"MONTHLY BANK LEDGER FEE",reference:"FEE-01",debitMinor:"696000",creditMinor:"0",classification:"BANK_FEE"};
    const purchase:EtimsEvidenceForMatch={id:"purchase-fee",reportType:"PURCHASES",transactionType:"PURCHASE",invoiceDate:"2026-11-07",invoiceNumber:"SUP-FEE",cuInvoiceNumber:null,totalMinor:"696000"};
    expect(reconcileEtimsToBank([bankFee],[purchase])[0]?.status).toBe("NO_BANK_MATCH");
  });
  it("does not reuse one bank transaction for multiple eTIMS records", () => {
    const recordsTwice=[records[1]!,{...records[1]!,id:"purchase-2",invoiceNumber:"SUP-882"}];
    const findings=reconcileEtimsToBank([{...bank[2]!,reference:"SUP-881"}],recordsTwice);
    expect(findings[0]?.bankEntryId).toBe("supplier");
    expect(findings[1]?.status).toBe("NO_BANK_MATCH");
  });
  it("can match a bank transfer only when it carries an invoice reference", () => {
    const referenced = [{ ...bank[2]!, reference: "SUP-881" }];
    expect(reconcileEtimsToBank(referenced, [records[1]!])[0]?.status).toBe("MATCHED_BY_REFERENCE");
  });
});

describe("bank settlement to M-Pesa review", () => {
  it("suggests a same-day aggregate of M-Pesa receipts without confirming it", () => {
    const findings = reconcileBankSettlementsToMpesa(
      [{ id: "sweep", transactionDate: "2026-11-02", narration: "MPESA PAYBILL SETTLEMENT", reference: "MPB-01", debitMinor: "0", creditMinor: "1160000", classification: "MPESA_SETTLEMENT" }],
      [
        { id: "receipt-1", transactionDate: "2026-11-02", receiptCode: "QX100", amountMinor: "500000" },
        { id: "receipt-2", transactionDate: "2026-11-02", receiptCode: "QX101", amountMinor: "660000" },
      ],
    );
    expect(findings[0]).toMatchObject({
      status: "AMOUNT_DATE_CANDIDATE", mpesaTransactionIds: ["receipt-1", "receipt-2"],
      receiptCodes: ["QX100", "QX101"], amountDifferenceMinor: "0",
    });
    expect(findings[0]?.explanation).toContain("before confirming");
  });

  it("does not reuse the same receipt group for a second settlement", () => {
    const entries=[
      {id:"sweep-1",transactionDate:"2026-11-02",narration:"MPESA PAYBILL SETTLEMENT",reference:"SWP1",debitMinor:"0",creditMinor:"1160000",classification:"MPESA_SETTLEMENT" as const},
      {id:"sweep-2",transactionDate:"2026-11-03",narration:"MPESA PAYBILL SETTLEMENT",reference:"SWP2",debitMinor:"0",creditMinor:"1160000",classification:"MPESA_SETTLEMENT" as const},
    ];
    const receipts=[
      {id:"receipt-1",transactionDate:"2026-11-02",receiptCode:"QX100",amountMinor:"500000"},
      {id:"receipt-2",transactionDate:"2026-11-02",receiptCode:"QX101",amountMinor:"660000"},
    ];
    const findings=reconcileBankSettlementsToMpesa(entries,receipts);
    expect(findings[0]?.status).toBe("AMOUNT_DATE_CANDIDATE");
    expect(findings[1]?.status).toBe("NO_MPESA_ACTIVITY");
  });
  it("flags an unresolved settlement rather than treating it as revenue", () => {
    const findings = reconcileBankSettlementsToMpesa(
      [{ id: "sweep", transactionDate: "2026-11-02", narration: "MPESA TILL SWEEP", reference: null, debitMinor: "0", creditMinor: "2900000", classification: "MPESA_SETTLEMENT" }],
      [{ id: "receipt-1", transactionDate: "2026-11-02", receiptCode: "QX100", amountMinor: "100000" }],
    );
    expect(findings[0]?.status).toBe("NO_MPESA_ACTIVITY");
    expect(findings[0]?.bankEntryId).toBe("sweep");
  });
});

describe("month-end close readiness", () => {
  it("blocks close for unresolved exceptions and evidence discrepancies, not universally missing source types", () => {
    const result = calculateCloseReadiness({
      hasMpesaActivity: true, hasBankStatement: true, hasEtimsSales: false, hasEtimsPurchases: true,
      openExceptions: 2, unmatchedBankEntries: 1, etimsReviewFindings: 1, bankBalanceMismatches: 0, rejectedImportRows: 3,
    });
    expect(result.ready).toBe(false);
    expect(result.blockers.map((item) => item.code)).toEqual([
      "OPEN_EXCEPTIONS", "UNMATCHED_BANK_ENTRIES", "ETIMS_REVIEW_REQUIRED", "REJECTED_IMPORT_ROWS",
    ]);
  });
  it("allows a client with no M-Pesa, bank or eTIMS data when there are no actual discrepancies", () => {
    expect(calculateCloseReadiness({
      hasMpesaActivity: false, hasBankStatement: false, hasEtimsSales: false, hasEtimsPurchases: false,
      openExceptions: 0, unmatchedBankEntries: 0, etimsReviewFindings: 0, bankBalanceMismatches: 0, rejectedImportRows: 0,
    })).toEqual({ ready: true, blockers: [] });
  });
});
