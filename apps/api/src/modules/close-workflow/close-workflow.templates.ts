export type CloseTaskCategory =
  | "MPESA" | "BANK" | "ETIMS" | "RECEIVABLES" | "EXPENSES"
  | "DOCUMENTS" | "TAX" | "REVIEW" | "GENERAL";
export type CloseTaskPriority = "LOW" | "NORMAL" | "HIGH" | "URGENT";
export interface CloseTaskDefinition {
  key: string;
  title: string;
  instructions: string;
  category: CloseTaskCategory;
  priority: CloseTaskPriority;
  isRequired: boolean;
  dueDay: number | null;
}
export interface BuiltinCloseTemplate {
  id: "VAT_REGISTERED_SME" | "NON_VAT_SME" | "PAYROLL_ONLY";
  name: string;
  description: string;
  tasks: CloseTaskDefinition[];
}
const task = (
  key: string, title: string, instructions: string, category: CloseTaskCategory,
  dueDay: number | null = null, isRequired = true, priority: CloseTaskPriority = "NORMAL",
): CloseTaskDefinition => ({ key, title, instructions, category, dueDay, isRequired, priority });

/**
 * Starter checklists are workflow examples, not tax guidance. Filing
 * applicability and due dates must be confirmed and entered by the practice.
 */
export const BUILTIN_CLOSE_TEMPLATES: BuiltinCloseTemplate[] = [
  {
    id: "VAT_REGISTERED_SME",
    name: "VAT-registered business",
    description: "Monthly evidence gathering, reconciliation and review for a VAT-registered client. Confirm every statutory obligation and due date separately.",
    tasks: [
      task("mpesa-import", "Import M-Pesa statements", "Upload the client's Paybill/Till statement for the period and review rejected or duplicate rows.", "MPESA", 5),
      task("bank-import", "Import bank statements", "Upload the relevant bank statement exports and resolve opening/closing balance warnings.", "BANK", 6),
      task("etims-sales", "Collect and import sales evidence", "Obtain the client's eTIMS sales report and check the imported period and rejected rows.", "ETIMS", 7),
      task("etims-purchases", "Collect and import purchase evidence", "Obtain the client's eTIMS purchase report and review source validation warnings.", "ETIMS", 7),
      task("mpesa-reconcile", "Reconcile M-Pesa receipts", "Run reconciliation, review suggested matches and resolve unmatched or reversed receipts.", "MPESA", 10),
      task("bank-etims-review", "Review bank and eTIMS differences", "Investigate settlement movements, unmatched bank entries and eTIMS reference/amount differences.", "BANK", 12),
      task("receivables-review", "Review receivables and customer balances", "Inspect outstanding invoices, payment allocations, ageing and customer statements.", "RECEIVABLES", 15),
      task("expenses-review", "Review expenses and supporting receipts", "Check recorded expenses, categories, due bills and required receipt evidence.", "EXPENSES", 16),
      task("statutory-due-date", "Confirm applicable statutory tasks and due dates", "Confirm the client's actual filing obligations and record the verified due dates. This checklist does not determine tax applicability or filing deadlines.", "TAX", null, true, "HIGH"),
      task("preparer-review", "Complete preparer review", "Check unresolved exceptions, missing evidence and report totals. Add clear notes for the reviewer.", "REVIEW", 20),
      task("client-follow-up", "Follow up outstanding client documents", "Send the appropriate secure document requests and record any agreed delivery date.", "DOCUMENTS", 12, false),
    ],
  },
  {
    id: "NON_VAT_SME",
    name: "Non-VAT business",
    description: "Monthly collection, M-Pesa/bank reconciliation, expense review and close preparation. Confirm the client's actual compliance obligations.",
    tasks: [
      task("mpesa-import", "Import M-Pesa statements", "Upload the client's Paybill/Till statement for the period and review rejected or duplicate rows.", "MPESA", 5),
      task("bank-import", "Import bank statements", "Upload relevant bank statement exports and review balance warnings.", "BANK", 6),
      task("sales-evidence", "Collect monthly sales records", "Collect the client's sales register and supporting source documents for the period.", "DOCUMENTS", 8),
      task("mpesa-reconcile", "Reconcile M-Pesa receipts", "Run reconciliation and investigate unmatched, partial and reversed payments.", "MPESA", 10),
      task("bank-review", "Review bank movements", "Explain unidentified credits/debits and review M-Pesa settlement sweeps.", "BANK", 12),
      task("receivables-review", "Review receivables and customer balances", "Inspect open invoices, allocations, ageing and overdue customer balances.", "RECEIVABLES", 15),
      task("expenses-review", "Review expenses and supporting receipts", "Check recorded expenses, categories and evidence for the period.", "EXPENSES", 16),
      task("statutory-due-date", "Confirm applicable statutory tasks and due dates", "Confirm the client's actual filing obligations and record verified dates. Do not assume this template determines applicability.", "TAX", null, true, "HIGH"),
      task("preparer-review", "Complete preparer review", "Review financial summaries, open exceptions and missing evidence before submitting for review.", "REVIEW", 20),
      task("client-follow-up", "Follow up outstanding client documents", "Send secure requests for missing documents and record follow-up notes.", "DOCUMENTS", 12, false),
    ],
  },
  {
    id: "PAYROLL_ONLY",
    name: "Payroll-only client",
    description: "Payroll evidence and payment review checklist. Statutory tasks and dates must be configured from verified client-specific obligations.",
    tasks: [
      task("payroll-summary", "Collect approved payroll summary", "Obtain the final payroll register and evidence of approval from the authorised client contact.", "DOCUMENTS", 3),
      task("payroll-changes", "Review payroll changes", "Check new starters, leavers, salary changes and other approved payroll adjustments.", "REVIEW", 4),
      task("bank-import", "Import bank statement", "Upload the relevant bank statement covering payroll disbursements.", "BANK", 6),
      task("salary-payments", "Review salary payment evidence", "Compare payroll totals with bank payment evidence. Investigate differences without assuming payment from a payroll register.", "BANK", 8),
      task("deductions-review", "Review payroll deductions and supporting records", "Check that the client's payroll deductions are supported by the approved payroll records.", "TAX", 10),
      task("statutory-due-date", "Confirm applicable payroll obligations and due dates", "Confirm the client's actual obligations and enter verified dates. This checklist is not a filing calendar or tax advice.", "TAX", null, true, "HIGH"),
      task("client-approval", "Record client payroll approval", "Record the authorised client's approval and retain the supporting evidence reference.", "REVIEW", 5),
      task("preparer-review", "Complete payroll preparer review", "Check totals, payment evidence, review notes and missing documents before submission.", "REVIEW", 12),
      task("client-follow-up", "Follow up missing payroll evidence", "Send secure requests for missing records and record the expected response date.", "DOCUMENTS", 7, false),
    ],
  },
];
export function getBuiltinCloseTemplate(id: string): BuiltinCloseTemplate | undefined {
  return BUILTIN_CLOSE_TEMPLATES.find((template) => template.id === id);
}
