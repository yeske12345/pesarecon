# Ujumu Pesa Ledger
## Coming Soon

This page lists planned capabilities that are not yet available in the current release. These are roadmap items, not delivery-date promises. Features may change as we validate priorities with accountants and businesses.

The existing product already supports M-Pesa statement and invoice imports, reconciliation, payment allocation, exception handling, audit history, and CSV/XLSX/PDF reporting. The items below extend that foundation.

## Planned features

### Invoicing and customer collections

1. **Branded PDF invoices**  
   Downloadable, printable invoices with business branding, customer details, line items, due dates and payment instructions.

2. **Customer account statements**  
   Date-filtered customer statements showing invoices, payments, credits, reversals and outstanding balances, with PDF and CSV export.

3. **Payment reminders**  
   Ready-to-send customer reminders based on actual invoice balances, with copy/share options first and automated delivery considered later.

4. **Recurring invoices**  
   Reusable invoice templates and scheduled draft generation, with review before an invoice is issued.

5. **Payment ageing and credit control**  
   Configurable ageing buckets, overdue balances, customer credit limits, payment promises and dispute tracking.

### Expenses and cash-flow visibility

6. **Expense register and receipt attachments**  
   Record expenses by supplier, category, date and amount, and attach supporting receipts securely.

7. **Recurring expense templates**  
   Prepare repeating expense entries for review instead of silently posting transactions.

8. **Budgets and spending categories**  
   Set monthly category budgets and compare recorded spending against those budgets.

9. **Cash-flow calendar**  
   View invoice due dates, expected collections and upcoming bills. Forecasts will be clearly labelled as estimates.

### KRA and eTIMS reconciliation

10. **KRA eTIMS / iTax report import:** Upload KRA sales and purchase transaction exports in supported CSV or Excel formats. Preview the rows, map columns and check the data before importing. The supported formats will be confirmed against the actual KRA exports.

11. **Sales reconciliation:** Compare imported KRA sales records with Ujumu invoices and incoming M-Pesa payments to help identify sales that have not been recorded or linked correctly.

12. **Purchase reconciliation:** Compare supplier payments and recorded expenses with KRA purchase-invoice records, helping accountants find payments with missing, unmatched or inconsistent purchase evidence.

13. **Tax-record discrepancy review:** Flag missing records, unmatched payments, duplicates and amount or date differences for accountant investigation. A difference is a review flag, not an automatic finding of tax non-compliance: M-Pesa payments and eTIMS invoices represent different events and may fall in different periods.

These features are planned as report-import and reconciliation tools. They will not issue eTIMS invoices, submit tax returns or represent Ujumu as a KRA-certified integrator.

### Accountant and client workflows

14. **Secure client document requests**\
    Create scoped, expiring upload links so clients can submit statements, invoices and supporting documents without accessing the accountant workspace.

15. **Monthly close tasks and statutory reminders**\
    Create period-based checklists, assign work and track configurable tax and payroll deadlines. Reminders are workflow aids, not tax advice or automatic filing.

16. **Practice workload dashboard**\
    See the status of every client close, assigned staff, outstanding documents, overdue tasks and reviewer queues.

17. **Month review, approval and period locking**\
    Let preparers submit a completed month for review. Authorised reviewers can approve and lock it, with audited, permission-controlled reopening.

18. **Reusable close templates and client collection portal**\
    Reuse checklists for each accounting period and provide clients with a mobile-friendly place to submit requested evidence and see outstanding requests.

### Multi-account and platform capabilities

19. **Multi-branch and multi-till management**\
    Organise branches, assign M-Pesa payment accounts, restrict staff access by branch and produce branch-level or consolidated reports.

20. **Email and WhatsApp notifications**\
    Notify authorised users about completed reconciliations, assigned exceptions, unusual variances and outstanding tasks. WhatsApp delivery will depend on an approved Business Platform/provider connection and may incur messaging charges.

21. **Public API and webhooks**\
    Provide secure, documented access for approved external systems, with scoped credentials, rate limits, audit logging and event notifications.

22. **Bank reconciliation and accounting integrations**\
    Expand statement reconciliation to supported bank formats and provide verified export/integration workflows for accounting platforms such as QuickBooks Online and Zoho Books.

## Additional integrations under consideration

These are later-stage possibilities and depend on customer demand, provider access, technical validation and any required approvals:

- **Safaricom Daraja C2B integration:** receive live payment notifications for participating client Paybills and Tills after the required client authorisation, Safaricom production onboarding and security review. Statement uploads will remain available for historical records and accounts without a live connection.
- **Document OCR and extraction:** extract information from supported PDFs and images, with human review before financial records are accepted.
- **Advanced matching and anomaly detection:** configurable matching rules and unusual-activity flags, without allowing uncertain automated matches to bypass review.
- **Custom reports and practice branding:** configurable report layouts, logos, colours and additional export profiles.
- **Expanded team, client and storage capacity:** additional plan capacity and assisted migration options as usage grows.

## Not currently planned as part of the core product

Ujumu is being developed as a reconciliation and accountant-workflow product, not as a replacement for every accounting system. A full general ledger, double-entry accounting suite, payroll engine, fixed-asset register and automated tax filing are not committed features. They will only be reconsidered if customer research demonstrates a clear need.

---

**Roadmap note:** Existing functionality and planned functionality are deliberately separated. No item on this page should be represented as available until it has been implemented, tested and released.
