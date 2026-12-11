import type { PaymentPromiseStatus } from "@ujumu/shared";
import { NotFoundError, ValidationError } from "@ujumu/shared";
import { assembleStatement, buildReminderMessage, buildWhatsAppUrl, csvCell, normalizeWhatsAppPhone, sanitizeFilenamePart, type AgeingSummary, type StatementEntry, type StatementEvent } from "./receivables.domain.js";
import { renderInvoicePdf, renderStatementPdf } from "./receivables.pdf.js";

export interface BusinessIdentity {
  id: string;
  name: string;
  registrationNumber: string | null;
  businessType: string | null;
  currency: string;
  timezone: string;
  canWrite: boolean;
  branding: { practiceName: string | null; accentColor: string | null; footerNote: string | null };
}

export interface PaymentAccountSummary {
  id: string;
  accountType: string;
  accountIdentifier: string;
  displayName: string | null;
}

export interface ReceivablesInvoice {
  id: string;
  businessId: string;
  customerId: string | null;
  invoiceNumber: string;
  customerName: string | null;
  customerPhone: string | null;
  customerEmail: string | null;
  amountDueMinor: string;
  paidMinor: string;
  outstandingMinor: string;
  currency: string;
  issueDate: string;
  dueDate: string | null;
  paymentReference: string | null;
  description: string | null;
  status: string;
}

export interface InvoicePaymentSummary {
  id: string;
  receiptCode: string | null;
  occurredAt: Date;
  amountMinor: string;
  reversedMinor: string;
  allocationType: string;
}

export interface InvoicePdfData {
  business: BusinessIdentity;
  invoice: ReceivablesInvoice;
  paymentAccounts: PaymentAccountSummary[];
  payments: InvoicePaymentSummary[];
}

export interface StatementCustomer {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
}

export interface StatementSource {
  business: BusinessIdentity;
  customer: StatementCustomer;
  events: StatementEvent[];
}

export interface CustomerStatementDto {
  business: { id: string; name: string; registrationNumber: string | null; currency: string; timezone: string };
  customer: StatementCustomer;
  range: { from: string | null; to: string | null };
  openingBalanceMinor: string;
  totalDebitsMinor: string;
  totalCreditsMinor: string;
  closingBalanceMinor: string;
  entries: StatementEntry[];
  generatedAt: string;
}

export interface AgeingPromiseSummary {
  id: string;
  customerId: string;
  customerName: string;
  invoiceId: string | null;
  invoiceNumber: string | null;
  promisedAmountMinor: string;
  promisedDate: string;
  status: PaymentPromiseStatus;
  note: string | null;
  isOverdue: boolean;
}

export interface AgeingDto extends AgeingSummary {
  timezone: string;
  currency: string;
  promises: AgeingPromiseSummary[];
}

export interface InvoiceReminderDto {
  invoiceId: string;
  invoiceNumber: string;
  customerName: string | null;
  businessName: string;
  outstandingMinor: string;
  currency: string;
  dueDate: string | null;
  asOf: string;
  isOverdue: boolean;
  eligible: boolean;
  ineligibleReason: string | null;
  message: string | null;
  whatsappPhone: string | null;
  whatsappUrl: string | null;
  whatsappDisabledReason: string | null;
}

export interface PaymentPromiseRecord {
  id: string;
  businessId: string;
  customerId: string;
  customerName: string;
  invoiceId: string | null;
  invoiceNumber: string | null;
  promisedAmountMinor: string;
  currency: string;
  promisedDate: string;
  note: string | null;
  status: PaymentPromiseStatus;
  createdBy: string;
  createdByName: string | null;
  updatedBy: string | null;
  completedAt: Date | null;
  completedBy: string | null;
  completedByName: string | null;
  isOverdue: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface PromiseFilters {
  customerId?: string;
  status?: PaymentPromiseStatus;
  overdueOnly?: boolean;
}

export interface CreatePromiseInput {
  businessId: string;
  customerId: string;
  userId: string;
  invoiceId?: string | null;
  promisedAmountMinor: string;
  promisedDate: string;
  note?: string | null;
}

export interface UpdatePromiseInput {
  businessId: string;
  customerId: string;
  promiseId: string;
  userId: string;
  expectedStatus?: PaymentPromiseStatus;
  changes: {
    invoiceId?: string | null;
    promisedAmountMinor?: string;
    promisedDate?: string;
    note?: string | null;
    status?: PaymentPromiseStatus;
  };
}

export interface ReceivablesRepository {
  getInvoicePdfData(businessId: string, invoiceId: string, userId: string): Promise<InvoicePdfData | null>;
  getStatementSource(businessId: string, customerId: string, userId: string): Promise<StatementSource | null>;
  getAgeing(businessId: string, userId: string, asOf: string | undefined): Promise<{ business: BusinessIdentity; asOf: string; summary: AgeingSummary; promises: AgeingPromiseSummary[] } | null>;
  listPromises(businessId: string, userId: string, filters: PromiseFilters): Promise<PaymentPromiseRecord[] | null>;
  listCustomerPromises(businessId: string, customerId: string, userId: string, status?: PaymentPromiseStatus): Promise<PaymentPromiseRecord[] | null>;
  createPromise(input: CreatePromiseInput): Promise<PaymentPromiseRecord | null>;
  updatePromise(input: UpdatePromiseInput): Promise<PaymentPromiseRecord | null>;
}

export interface ReceivablesService {
  invoicePdf(businessId: string, invoiceId: string, userId: string): Promise<{ buffer: Buffer; filename: string } | null>;
  reminder(businessId: string, invoiceId: string, userId: string): Promise<InvoiceReminderDto | null>;
  statement(businessId: string, customerId: string, userId: string, range: { from: string | null; to: string | null }): Promise<CustomerStatementDto | null>;
  statementCsv(businessId: string, customerId: string, userId: string, range: { from: string | null; to: string | null }): Promise<{ content: string; filename: string } | null>;
  statementPdf(businessId: string, customerId: string, userId: string, range: { from: string | null; to: string | null }): Promise<{ buffer: Buffer; filename: string } | null>;
  ageing(businessId: string, userId: string, asOf?: string): Promise<AgeingDto | null>;
  listPromises(businessId: string, userId: string, filters: PromiseFilters): Promise<PaymentPromiseRecord[] | null>;
  listCustomerPromises(businessId: string, customerId: string, userId: string, status?: PaymentPromiseStatus): Promise<PaymentPromiseRecord[] | null>;
  createPromise(input: CreatePromiseInput): Promise<PaymentPromiseRecord>;
  updatePromise(input: UpdatePromiseInput): Promise<PaymentPromiseRecord>;
}

/** Today's calendar date in a client business timezone. */
export function localDateInTimeZone(timezone: string, now = new Date()): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(now);
  } catch {
    throw new ValidationError("The client business timezone is not a valid IANA timezone.");
  }
}

function paymentInstructions(accounts: PaymentAccountSummary[], reference: string): Array<{ label: string; detail: string }> {
  const instructions: Array<{ label: string; detail: string }> = [];
  for (const account of accounts) {
    const suffix = `Use ${reference} as the account reference.`;
    if (account.accountType === "PAYBILL") {
      instructions.push({ label: "M-Pesa Paybill", detail: `${account.accountIdentifier}${account.displayName ? ` (${account.displayName})` : ""}. ${suffix}` });
    } else if (account.accountType === "TILL") {
      instructions.push({ label: "M-Pesa Till", detail: `${account.accountIdentifier}${account.displayName ? ` (${account.displayName})` : ""}. ${suffix}` });
    } else if (account.accountType === "POCHI") {
      instructions.push({ label: "M-Pesa Pochi", detail: `${account.accountIdentifier}${account.displayName ? ` (${account.displayName})` : ""}. ${suffix}` });
    } else {
      instructions.push({ label: account.displayName ?? "Payment account", detail: `${account.accountIdentifier}. ${suffix}` });
    }
  }
  return instructions;
}

function statementCsv(dto: CustomerStatementDto): string {
  const rows: unknown[][] = [
    ["Ujumu customer account statement"],
    ["Business", dto.business.name],
    ["Customer", dto.customer.name],
    ["Currency", dto.business.currency],
    ["Period", dto.range.from && dto.range.to ? `${dto.range.from} to ${dto.range.to}` : dto.range.from ? `From ${dto.range.from}` : dto.range.to ? `Through ${dto.range.to}` : "All time"],
    ["Generated", dto.generatedAt],
    [],
    ["Opening balance (minor units)", dto.openingBalanceMinor],
    ["Total debits (minor units)", dto.totalDebitsMinor],
    ["Total credits (minor units)", dto.totalCreditsMinor],
    ["Closing balance (minor units)", dto.closingBalanceMinor],
    [],
    ["Date", "Type", "Reference", "Description", "Debit (minor)", "Credit (minor)", "Running balance (minor)"],
    ...dto.entries.map((entry) => [entry.occurredOn, entry.kind, entry.reference, entry.description, entry.debitMinor, entry.creditMinor, entry.runningBalanceMinor]),
  ];
  return `${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}\r\n`;
}

export function createReceivablesService(repository: ReceivablesRepository): ReceivablesService {
  async function statementDto(businessId: string, customerId: string, userId: string, range: { from: string | null; to: string | null }): Promise<CustomerStatementDto | null> {
    const source = await repository.getStatementSource(businessId, customerId, userId);
    if (!source) return null;
    const assembled = assembleStatement(source.events, range);
    return {
      business: {
        id: source.business.id,
        name: source.business.name,
        registrationNumber: source.business.registrationNumber,
        currency: source.business.currency,
        timezone: source.business.timezone,
      },
      customer: source.customer,
      range,
      ...assembled,
      generatedAt: new Date().toISOString(),
    };
  }

  return {
    async invoicePdf(businessId, invoiceId, userId) {
      const data = await repository.getInvoicePdfData(businessId, invoiceId, userId);
      if (!data || data.invoice.status === "DRAFT") return null;
      return { buffer: renderInvoicePdf(data), filename: `invoice-${sanitizeFilenamePart(data.invoice.invoiceNumber, "invoice")}.pdf` };
    },
    async reminder(businessId, invoiceId, userId) {
      const data = await repository.getInvoicePdfData(businessId, invoiceId, userId);
      if (!data) return null;
      const asOf = localDateInTimeZone(data.business.timezone);
      const eligible = data.invoice.status !== "VOID" && data.invoice.status !== "DRAFT" && BigInt(data.invoice.outstandingMinor) > 0n;
      const reference = data.invoice.paymentReference || data.invoice.invoiceNumber;
      const instructions = paymentInstructions(data.paymentAccounts, reference);
      const phone = normalizeWhatsAppPhone(data.invoice.customerPhone);
      const base = {
        invoiceId: data.invoice.id,
        invoiceNumber: data.invoice.invoiceNumber,
        customerName: data.invoice.customerName,
        businessName: data.business.name,
        outstandingMinor: data.invoice.outstandingMinor,
        currency: data.invoice.currency,
        dueDate: data.invoice.dueDate,
        asOf,
        eligible,
        ineligibleReason: eligible ? null : data.invoice.status === "VOID" ? "Void invoices cannot be reminded." : data.invoice.status === "DRAFT" ? "Issue this draft before preparing a payment reminder." : "This invoice has no outstanding balance.",
        whatsappPhone: phone,
        whatsappDisabledReason: phone ? null : "The customer has no valid phone number for WhatsApp. You can still copy the message.",
      };
      if (!eligible) return { ...base, isOverdue: false, message: null, whatsappUrl: null };
      const generated = buildReminderMessage({
        invoiceNumber: data.invoice.invoiceNumber,
        customerName: data.invoice.customerName,
        businessName: data.business.name,
        outstandingMinor: data.invoice.outstandingMinor,
        currency: data.invoice.currency,
        dueDate: data.invoice.dueDate,
        asOf,
        paymentReference: data.invoice.paymentReference,
        paymentInstructions: instructions,
      });
      return {
        ...base,
        isOverdue: generated.isOverdue,
        message: generated.message,
        whatsappUrl: phone ? buildWhatsAppUrl(phone, generated.message) : null,
      };
    },
    statement: statementDto,
    async statementCsv(businessId, customerId, userId, range) {
      const dto = await statementDto(businessId, customerId, userId, range);
      if (!dto) return null;
      const period = range.from && range.to ? `${range.from}-to-${range.to}` : range.from ? `from-${range.from}` : range.to ? `through-${range.to}` : "all-time";
      return { content: statementCsv(dto), filename: `statement-${sanitizeFilenamePart(dto.customer.name, "customer")}-${period}.csv` };
    },
    async statementPdf(businessId, customerId, userId, range) {
      const dto = await statementDto(businessId, customerId, userId, range);
      if (!dto) return null;
      const period = range.from && range.to ? `${range.from}-to-${range.to}` : range.from ? `from-${range.from}` : range.to ? `through-${range.to}` : "all-time";
      return { buffer: renderStatementPdf(dto), filename: `statement-${sanitizeFilenamePart(dto.customer.name, "customer")}-${period}.pdf` };
    },
    async ageing(businessId, userId, asOf) {
      const result = await repository.getAgeing(businessId, userId, asOf);
      if (!result) return null;
      return {
        ...result.summary,
        timezone: result.business.timezone,
        currency: result.business.currency,
        promises: result.promises,
      };
    },
    listPromises: (businessId, userId, filters) => repository.listPromises(businessId, userId, filters),
    listCustomerPromises: (businessId, customerId, userId, status) => repository.listCustomerPromises(businessId, customerId, userId, status),
    async createPromise(input) {
      const record = await repository.createPromise({ ...input, note: input.note?.trim() || null });
      if (!record) throw new NotFoundError("Customer not found or you do not have permission to record promises.");
      return record;
    },
    async updatePromise(input) {
      const record = await repository.updatePromise({ ...input, changes: { ...input.changes, note: input.changes.note === undefined ? undefined : input.changes.note?.trim() || null } });
      if (!record) throw new NotFoundError("Promise not found or you do not have permission to change it.");
      return record;
    },
  };
}
