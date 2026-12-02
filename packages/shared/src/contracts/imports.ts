export interface ImportColumnMapping {
  receiptCode?: number | null;
  transactionAt?: number | null;
  amount?: number | null;
  paidIn?: number | null;
  withdrawn?: number | null;
  direction?: number | null;
  payerName?: number | null;
  payerPhone?: number | null;
  accountReference?: number | null;
  details?: number | null;
}

export interface InvoiceColumnMapping {
  invoiceNumber?: number | null;
  customerName?: number | null;
  customerPhone?: number | null;
  customerEmail?: number | null;
  amountDue?: number | null;
  issueDate?: number | null;
  dueDate?: number | null;
  paymentReference?: number | null;
  description?: number | null;
}

export interface CustomerColumnMapping {
  name?: number | null;
  phone?: number | null;
  email?: number | null;
  externalReference?: number | null;
}
