import { ValidationError, type InvoiceStatus } from "@ujumu/shared";

export interface InvoicePaymentReversalRecord { id: string; amountMinor: string; reason: string; reversedAt: Date; reversedBy: string; }
export interface InvoicePaymentHistoryRecord {
  allocationId: string; transactionId: string; receiptCode: string | null; transactionAt: Date | null;
  allocatedMinor: string; reversedMinor: string; effectiveMinor: string; allocationType: string; source: string;
  allocatedAt: Date; allocatedBy: string; reversals: InvoicePaymentReversalRecord[];
}
export interface InvoiceRecord {
  id: string; businessId: string; customerId: string | null; customerName: string | null; customerPhone: string | null; customerEmail: string | null; importRowId: string | null; sourceImportBatchId: string | null; sourceRowNumber: number | null; sourceFilename: string | null;
  invoiceNumber: string; amountDueMinor: string; currency: string; issueDate: string; dueDate: string | null;
  paymentReference: string | null; description: string | null; status: InvoiceStatus;
  paidMinor: string; outstandingMinor: string; hasAllocations: boolean; paymentHistory?: InvoicePaymentHistoryRecord[]; createdAt: Date; updatedAt: Date;
}
export interface CreateInvoiceInput {
  businessId: string; userId: string; invoiceNumber: string; customerId?: string | null; customerName?: string | null; customerPhone?: string | null; customerEmail?: string | null;
  amountDueMinor: string; currency?: string; issueDate: string; dueDate?: string | null;
  paymentReference?: string | null; description?: string | null;
}
export interface UpdateInvoiceInput {
  businessId: string; invoiceId: string; userId: string;
  changes: { invoiceNumber?: string; customerId?: string | null; customerName?: string | null; customerPhone?: string | null; customerEmail?: string | null; amountDueMinor?: string; issueDate?: string; dueDate?: string | null; paymentReference?: string | null; description?: string | null };
}
export interface InvoicesRepository {
  listForBusiness(businessId: string, userId: string, filters?: { search?: string; status?: InvoiceStatus }): Promise<InvoiceRecord[] | null>;
  findForBusiness(businessId: string, invoiceId: string, userId: string): Promise<InvoiceRecord | null>;
  createForBusiness(input: CreateInvoiceInput): Promise<InvoiceRecord | null>;
  updateForBusiness(input: UpdateInvoiceInput): Promise<InvoiceRecord | null>;
  voidForBusiness(input: { businessId: string; invoiceId: string; userId: string }): Promise<InvoiceRecord | null>;
}
export interface InvoicesService extends InvoicesRepository {}
export function createInvoicesService(repository: InvoicesRepository): InvoicesService {
  return {
    listForBusiness: (businessId, userId, filters) => repository.listForBusiness(businessId, userId, filters),
    findForBusiness: (businessId, invoiceId, userId) => repository.findForBusiness(businessId, invoiceId, userId),
    createForBusiness: (input) => repository.createForBusiness({ ...input, invoiceNumber: input.invoiceNumber.trim(), customerName: input.customerName?.trim() || null, customerPhone: input.customerPhone?.trim() || null, customerEmail: input.customerEmail?.trim().toLowerCase() || null, paymentReference: input.paymentReference?.trim() || null, description: input.description?.trim() || null }),
    async updateForBusiness(input) {
      const current = await repository.findForBusiness(input.businessId, input.invoiceId, input.userId);
      if (!current) return null;
      const issueDate = input.changes.issueDate ?? current.issueDate;
      const dueDate = Object.hasOwn(input.changes, "dueDate") ? input.changes.dueDate ?? null : current.dueDate;
      if (dueDate && dueDate < issueDate) throw new ValidationError("Due date cannot be earlier than issue date.");
      return repository.updateForBusiness({ ...input, changes: { ...input.changes, invoiceNumber: input.changes.invoiceNumber?.trim(), paymentReference: input.changes.paymentReference === undefined ? undefined : input.changes.paymentReference?.trim() || null, description: input.changes.description === undefined ? undefined : input.changes.description?.trim() || null, customerName: input.changes.customerName === undefined ? undefined : input.changes.customerName?.trim() || null, customerPhone: input.changes.customerPhone === undefined ? undefined : input.changes.customerPhone?.trim() || null, customerEmail: input.changes.customerEmail === undefined ? undefined : input.changes.customerEmail?.trim().toLowerCase() || null } });
    },
    voidForBusiness: (input) => repository.voidForBusiness(input),
  };
}
