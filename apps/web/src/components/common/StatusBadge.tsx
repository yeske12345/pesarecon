import type {
  ExceptionType,
  InvoiceStatus,
  PaymentAccountType,
  TransactionReconciliationStatus,
} from "@ujumu/shared";
import { Badge, type BadgeProps } from "@/components/ui/badge";

const transactionStatusConfig: Record<
  TransactionReconciliationStatus,
  { label: string; variant: BadgeProps["variant"] }
> = {
  MATCHED: { label: "Matched", variant: "success" },
  PARTIALLY_ALLOCATED: { label: "Partial", variant: "warning" },
  SUGGESTED: { label: "Suggested Match", variant: "demo" },
  UNMATCHED: { label: "Unmatched", variant: "danger" },
  REVERSED: { label: "Reversed", variant: "neutral" },
  PARTIALLY_REVERSED: { label: "Partly reversed", variant: "warning" },
  REVERSAL_REVIEW: { label: "Needs linking", variant: "warning" },
  OUTGOING: { label: "Outgoing", variant: "neutral" },
  NOT_ALLOCATABLE: { label: "Not allocatable", variant: "neutral" },
  LINKED_REVERSAL: { label: "Linked reversal", variant: "neutral" },
};

const invoiceStatusConfig: Record<
  InvoiceStatus,
  { label: string; variant: BadgeProps["variant"] }
> = {
  DRAFT: { label: "Draft", variant: "neutral" },
  PAID: { label: "Paid", variant: "success" },
  PARTIALLY_PAID: { label: "Partial", variant: "warning" },
  OPEN: { label: "Unpaid", variant: "danger" },
  VOID: { label: "Void", variant: "neutral" },
};

const accountTypeLabels: Record<PaymentAccountType, string> = {
  PAYBILL: "M-Pesa Paybill",
  TILL: "M-Pesa Till",
  POCHI: "M-Pesa Pochi",
  OTHER: "Other",
};

const exceptionLabels: Record<ExceptionType, string> = {
  UNMATCHED_PAYMENT: "Unmatched Payment",
  UNPAID_INVOICE: "Unpaid Invoice",
  AMBIGUOUS_MATCH: "Ambiguous Match",
  PARTIAL_PAYMENT: "Partial Payment",
  OVERPAYMENT: "Overpayment",
  POSSIBLE_DUPLICATE: "Potential Duplicate",
  REVERSAL_REVIEW: "Reversal Discrepancy",
  DATA_ISSUE: "Data Issue",
};

export function TransactionStatusBadge({ status }: { status: TransactionReconciliationStatus }) {
  const cfg = transactionStatusConfig[status];
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

export function InvoiceStatusBadge({ status }: { status: InvoiceStatus }) {
  const cfg = invoiceStatusConfig[status];
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

export function PaymentAccountTypeBadge({ type }: { type: PaymentAccountType }) {
  return <Badge variant="neutral">{accountTypeLabels[type]}</Badge>;
}

export function ExceptionTypeBadge({ type }: { type: ExceptionType }) {
  return <Badge variant="warning">{exceptionLabels[type]}</Badge>;
}
