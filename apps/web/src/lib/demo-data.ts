import type {
  ClientBusinessSummary,
  ExceptionPreviewItem,
  InvoicePreviewItem,
  PaymentAccountSummary,
  ReconciliationSummaryMetrics,
  TransactionPreviewItem,
} from "@ujumu/shared";

/**
 * Synthetic demonstration dataset for Milestone M0.1 UI preview.
 * All figures represent integer minor units (KES cents) and are pre-aggregated
 * snapshot fixtures—never live or authoritative financial records.
 */

export const DEMO_WORKSPACE = {
  id: "ws-demo-01",
  name: "Kamau & Associates Bookkeeping",
  roleLabel: "Workspace Owner (Demo)",
  periodLabel: "November 2026 (Synthetic Preview)",
} as const;

export const DEMO_BUSINESSES: ClientBusinessSummary[] = [
  {
    id: "biz-savannah",
    name: "Savannah Hardware Supplies Ltd",
    registrationNumber: "PVT-DEMO-104",
    currency: "KES",
    paymentAccountsCount: 2,
    unreconciledCount: 14,
    openExceptionsCount: 5,
    isActive: true,
  },
  {
    id: "biz-kileleshwa",
    name: "Kileleshwa Fresh Mart",
    registrationNumber: "BN-DEMO-289",
    currency: "KES",
    paymentAccountsCount: 2,
    unreconciledCount: 8,
    openExceptionsCount: 3,
    isActive: true,
  },
  {
    id: "biz-nairobi-print",
    name: "Nairobi Print & Packaging Co.",
    registrationNumber: "PVT-DEMO-512",
    currency: "KES",
    paymentAccountsCount: 1,
    unreconciledCount: 3,
    openExceptionsCount: 1,
    isActive: true,
  },
];

export const DEMO_PAYMENT_ACCOUNTS: PaymentAccountSummary[] = [
  {
    id: "pa-01",
    businessId: "biz-savannah",
    label: "Savannah Trade Paybill",
    type: "PAYBILL",
    identifier: "522533 / ACC-SHS",
    isActive: true,
  },
  {
    id: "pa-02",
    businessId: "biz-savannah",
    label: "Counter Walk-in Till",
    type: "TILL",
    identifier: "9041822",
    isActive: true,
  },
  {
    id: "pa-03",
    businessId: "biz-kileleshwa",
    label: "Kileleshwa Store Till",
    type: "TILL",
    identifier: "7182904",
    isActive: true,
  },
  {
    id: "pa-04",
    businessId: "biz-kileleshwa",
    label: "Wholesale Orders Pochi",
    type: "POCHI",
    identifier: "+254 700 000 112",
    isActive: true,
  },
  {
    id: "pa-05",
    businessId: "biz-nairobi-print",
    label: "Nairobi Print Paybill",
    type: "PAYBILL",
    identifier: "400200 / NPP",
    isActive: true,
  },
];

export const DEMO_SUMMARIES_BY_BUSINESS: Record<string, ReconciliationSummaryMetrics> = {
  "biz-savannah": {
    businessId: "biz-savannah",
    periodLabel: "Nov 1 – Nov 28, 2026",
    totalImportedMinor: "184520000", // KES 1,845,200.00
    reversedMinor: "0",
    matchedMinor: "158200000", // KES 1,582,000.00
    unmatchedMinor: "26320000", // KES 263,200.00
    outstandingInvoicesMinor: "41850000", // KES 418,500.00
    partialInvoicesCount: 4,
    overpaymentsMinor: "450000", // KES 4,500.00
    openExceptionsCount: 5,
    completionBasisPoints: 8574, // 85.74%
  },
  "biz-kileleshwa": {
    businessId: "biz-kileleshwa",
    periodLabel: "Nov 1 – Nov 28, 2026",
    totalImportedMinor: "92400000", // KES 924,000.00
    reversedMinor: "0",
    matchedMinor: "84100000", // KES 841,000.00
    unmatchedMinor: "8300000", // KES 83,000.00
    outstandingInvoicesMinor: "14200000", // KES 142,000.00
    partialInvoicesCount: 2,
    overpaymentsMinor: "120000", // KES 1,200.00
    openExceptionsCount: 3,
    completionBasisPoints: 9102, // 91.02%
  },
  "biz-nairobi-print": {
    businessId: "biz-nairobi-print",
    periodLabel: "Nov 1 – Nov 28, 2026",
    totalImportedMinor: "67850000", // KES 678,500.00
    reversedMinor: "0",
    matchedMinor: "64500000", // KES 645,000.00
    unmatchedMinor: "3350000", // KES 33,500.00
    outstandingInvoicesMinor: "9600000", // KES 96,000.00
    partialInvoicesCount: 1,
    overpaymentsMinor: "0",
    openExceptionsCount: 1,
    completionBasisPoints: 9506, // 95.06%
  },
};

export const DEMO_TRANSACTIONS_BY_BUSINESS: Record<string, TransactionPreviewItem[]> = {
  "biz-savannah": [
    {
      id: "tx-demo-01",
      receiptCode: "UKL9402DEMO1",
      transactionType: "PAYMENT",
      direction: "CREDIT",
      occurredAt: "2026-11-28 09:42 EAT",
      payerName: "Amina Construction Ltd",
      payerPhoneMasked: "2547** ***318",
      reference: "INV-2026-1042",
      accountLabel: "Savannah Trade Paybill",
      amountMinor: "18500000",
      unallocatedMinor: "0",
      status: "MATCHED",
    },
    {
      id: "tx-demo-02",
      receiptCode: "UKL9402DEMO2",
      transactionType: "PAYMENT",
      direction: "CREDIT",
      occurredAt: "2026-11-28 08:15 EAT",
      payerName: "Peter Mwangi",
      payerPhoneMasked: "2547** ***890",
      reference: null,
      accountLabel: "Counter Walk-in Till",
      amountMinor: "4250000",
      unallocatedMinor: "4250000",
      status: "UNMATCHED",
    },
    {
      id: "tx-demo-03",
      receiptCode: "UKL9398DEMO3",
      transactionType: "PAYMENT",
      direction: "CREDIT",
      occurredAt: "2026-11-27 16:20 EAT",
      payerName: "Rift Valley Builders",
      payerPhoneMasked: "2547** ***442",
      reference: "INV-2026-1039",
      accountLabel: "Savannah Trade Paybill",
      amountMinor: "12000000",
      unallocatedMinor: "0",
      status: "PARTIALLY_ALLOCATED",
    },
    {
      id: "tx-demo-04",
      receiptCode: "UKL9395DEMO4",
      transactionType: "PAYMENT",
      direction: "CREDIT",
      occurredAt: "2026-11-27 11:04 EAT",
      payerName: "Grace Wanjiku",
      payerPhoneMasked: "2547** ***119",
      reference: "HARDWARE",
      accountLabel: "Counter Walk-in Till",
      amountMinor: "6800000",
      unallocatedMinor: "6800000",
      status: "SUGGESTED",
    },
    {
      id: "tx-demo-05",
      receiptCode: "UKL9381DEMO5",
      transactionType: "REVERSAL",
      direction: "DEBIT",
      occurredAt: "2026-11-26 14:51 EAT",
      payerName: "Westlands Renovators",
      payerPhoneMasked: "2547** ***703",
      reference: "REV-1031",
      accountLabel: "Savannah Trade Paybill",
      amountMinor: "3500000",
      unallocatedMinor: "0",
      status: "REVERSED",
    },
  ],
  "biz-kileleshwa": [
    {
      id: "tx-demo-06",
      receiptCode: "UKL9401DEMO6",
      transactionType: "PAYMENT",
      direction: "CREDIT",
      occurredAt: "2026-11-28 10:05 EAT",
      payerName: "Bistro Nineteen",
      payerPhoneMasked: "2547** ***502",
      reference: "INV-KFM-410",
      accountLabel: "Wholesale Orders Pochi",
      amountMinor: "7400000",
      unallocatedMinor: "0",
      status: "MATCHED",
    },
    {
      id: "tx-demo-07",
      receiptCode: "UKL9392DEMO7",
      transactionType: "PAYMENT",
      direction: "CREDIT",
      occurredAt: "2026-11-27 13:18 EAT",
      payerName: "Samuel Otieno",
      payerPhoneMasked: "2547** ***621",
      reference: null,
      accountLabel: "Kileleshwa Store Till",
      amountMinor: "3150000",
      unallocatedMinor: "3150000",
      status: "UNMATCHED",
    },
  ],
  "biz-nairobi-print": [
    {
      id: "tx-demo-08",
      receiptCode: "UKL9388DEMO8",
      transactionType: "PAYMENT",
      direction: "CREDIT",
      occurredAt: "2026-11-27 15:40 EAT",
      payerName: "Acacia Publishers",
      payerPhoneMasked: "2547** ***214",
      reference: "INV-NPP-882",
      accountLabel: "Nairobi Print Paybill",
      amountMinor: "14500000",
      unallocatedMinor: "0",
      status: "MATCHED",
    },
  ],
};

export const DEMO_EXCEPTIONS_BY_BUSINESS: Record<string, ExceptionPreviewItem[]> = {
  "biz-savannah": [
    {
      id: "ex-demo-01",
      type: "AMBIGUOUS_MATCH",
      title: "2 candidate invoices match KES 68,000.00 within 48h window",
      referenceCode: "UKL9395DEMO4",
      amountMinor: "6800000",
      detectedAt: "2026-11-27 11:10 EAT",
      severity: "HIGH",
    },
    {
      id: "ex-demo-02",
      type: "UNMATCHED_PAYMENT",
      title: "Walk-in Till payment without account reference",
      referenceCode: "UKL9402DEMO2",
      amountMinor: "4250000",
      detectedAt: "2026-11-28 08:20 EAT",
      severity: "MEDIUM",
    },
    {
      id: "ex-demo-03",
      type: "OVERPAYMENT",
      title: "Customer remitted KES 4,500.00 above invoice INV-2026-1028 balance",
      referenceCode: "INV-2026-1028",
      amountMinor: "450000",
      detectedAt: "2026-11-26 17:05 EAT",
      severity: "MEDIUM",
    },
  ],
  "biz-kileleshwa": [
    {
      id: "ex-demo-04",
      type: "UNMATCHED_PAYMENT",
      title: "Store Till receipt missing invoice reference",
      referenceCode: "UKL9392DEMO7",
      amountMinor: "3150000",
      detectedAt: "2026-11-27 13:25 EAT",
      severity: "MEDIUM",
    },
  ],
  "biz-nairobi-print": [
    {
      id: "ex-demo-05",
      type: "PARTIAL_PAYMENT",
      title: "Invoice INV-NPP-879 has remaining balance of KES 15,000.00",
      referenceCode: "INV-NPP-879",
      amountMinor: "1500000",
      detectedAt: "2026-11-25 12:00 EAT",
      severity: "LOW",
    },
  ],
};

export const DEMO_INVOICES_BY_BUSINESS: Record<string, InvoicePreviewItem[]> = {
  "biz-savannah": [
    {
      id: "inv-demo-01",
      invoiceNumber: "INV-2026-1042",
      customerName: "Amina Construction Ltd",
      dueDate: "2026-11-30",
      totalMinor: "18500000",
      outstandingMinor: "0",
      status: "PAID",
    },
    {
      id: "inv-demo-02",
      invoiceNumber: "INV-2026-1039",
      customerName: "Rift Valley Builders",
      dueDate: "2026-11-29",
      totalMinor: "20000000",
      outstandingMinor: "8000000",
      status: "PARTIALLY_PAID",
    },
    {
      id: "inv-demo-03",
      invoiceNumber: "INV-2026-1035",
      customerName: "Karen Estate Developers",
      dueDate: "2026-11-24",
      totalMinor: "15400000",
      outstandingMinor: "15400000",
      status: "OPEN",
    },
    {
      id: "inv-demo-04",
      invoiceNumber: "INV-2026-1028",
      customerName: "Kilimani Hardware Mart",
      dueDate: "2026-11-20",
      totalMinor: "9500000",
      outstandingMinor: "0",
      status: "PAID",
    },
  ],
  "biz-kileleshwa": [
    {
      id: "inv-demo-05",
      invoiceNumber: "INV-KFM-410",
      customerName: "Bistro Nineteen",
      dueDate: "2026-11-28",
      totalMinor: "7400000",
      outstandingMinor: "0",
      status: "PAID",
    },
    {
      id: "inv-demo-06",
      invoiceNumber: "INV-KFM-408",
      customerName: "Lavington Catering",
      dueDate: "2026-11-25",
      totalMinor: "14200000",
      outstandingMinor: "14200000",
      status: "OPEN",
    },
  ],
  "biz-nairobi-print": [
    {
      id: "inv-demo-07",
      invoiceNumber: "INV-NPP-882",
      customerName: "Acacia Publishers",
      dueDate: "2026-11-28",
      totalMinor: "14500000",
      outstandingMinor: "0",
      status: "PAID",
    },
    {
      id: "inv-demo-08",
      invoiceNumber: "INV-NPP-879",
      customerName: "Highlands Coffee Roasters",
      dueDate: "2026-11-22",
      totalMinor: "4500000",
      outstandingMinor: "1500000",
      status: "PARTIALLY_PAID",
    },
  ],
};
