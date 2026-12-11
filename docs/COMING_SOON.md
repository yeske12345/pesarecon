# Ujumu Pesa Ledger

## Superseding capability status (2026-12-06)

This status table is the source of truth for the current development tree. Items below remain planned until implementation, tests and release acceptance all exist.

| Capability | Current status |
|---|---|
| Reconciliation, receivables, imports, expenses, budgets, cash-flow estimates, reports and monthly-close workflow | Implemented in development; automated tests exist, but not a production release |
| Public read-only API and webhook foundations | Implemented in development; PostgreSQL-shared rate limits now cover authentication, public API and public document-request routes; source/outbox atomicity is covered for reconciliation completion, exception assignment and document-request creation |
| Webhook delivery | Leased retry worker and terminal retry-cap handling implemented; the worker still requires a deployed/supervised process and operational monitoring |
| Client document portal | Secure expiring upload-only links; not a logged-in client inbox |
| Notifications | Event preference/delivery foundation; WhatsApp dry-run by default; no email sender or production WhatsApp credentials/templates/consent configured |
| Accounting integrations | OAuth connection and health checks; CSV reference exports; no invoice/customer/expense/payment data synchronisation |
| eTIMS | Synthetic imports and evidence-review foundation; actual KRA export compatibility and accountant acceptance remain |
| Bank reconciliation | One-to-one, exact full-amount invoice/expense evidence matching with manual confirmation, audit and period locks is implemented locally; split/partial payments and general ledger reconciliation remain planned |
| Multi-branch / multi-till | Multiple payment accounts exist; branch entities, staff scope and branch reporting are not implemented |
| Recurring invoices | Implemented in the development build: monthly, quarterly and annual templates with manual idempotent draft generation and explicit issue action. Not automatically issued or sent. |
| Exception-specific evidence upload | Separate tenant-scoped upload, private retrieval and void-with-audit workflow implemented locally; production storage/release gates remain |
| Daraja C2B | Not built; Safaricom production onboarding, permissions and credentials required |
| OCR / advanced anomaly detection | Not built; deliberately deferred |

Do not describe a partial, synthetic-fixture or OAuth-only integration as a completed live integration. Do not advertise unbuilt items as available in the app or pricing copy.

## Coming Soon

This page lists planned capabilities that are not yet available in the current release. These are roadmap items, not delivery-date promises. Features may change as we validate priorities with accountants and businesses.

The released product baseline supports M-Pesa statement and invoice imports, reconciliation, payment allocation, exception handling, audit history, and CSV/XLSX/PDF reporting. The current unreleased `beta-build` development tree now also contains the delivered Band 1 practice/reporting and reconciliation improvements, Band 2 receivables, Band 3 expenses and cash flow, and Band 4 client collaboration/integration foundations. Band 5 adds reusable close templates, per-period task checklists, staff assignment, a server-side practice workload matrix, independent review and database-enforced financial period locks. These are development-build capabilities, not a production release.

Important boundaries remain: WhatsApp dry-run is enabled unless the operator configures approved templates, consent and credentials; email sending is not configured. Accounting-provider OAuth stores and tests connections only. It does not synchronise financial records. Existing provider CSV files are reference exports, not provider-certified import templates. Statutory task templates are configurable workflow reminders, not tax advice or an authoritative filing calendar. Bank/eTIMS source formats still require validation against real anonymised client exports.

## Current development-build status

Band 5 monthly-close capabilities are implemented in the local development tree:
- Reusable VAT-registered, non-VAT and payroll-only starter checklists, plus practice-owned custom templates.
- Idempotent generation of period task snapshots, task ownership, due dates, status and completion audit.
- Practice workload matrix with per-client permissions and server-side staff/status filters.
- Independent preparer/reviewer workflow, reasoned return-for-changes, approval, owner lock and reasoned reopen.
- Database guards prevent dated financial writes during submission, approval and lock; reopening/requesting changes restores the permitted workflow.

The above is not yet production-released. Review the Band 5 plan for implementation details and verification evidence.

## Planned features

### Invoicing and customer collections

1. **Customer credit limits and dispute tracking**
   Optional credit limits and dispute records on top of the delivered ageing view and manual payment promises.

### KRA and eTIMS reconciliation

7. **KRA eTIMS / iTax report import:** Upload KRA sales and purchase transaction exports in supported CSV or Excel formats. Preview the rows, map columns and check the data before importing. The supported formats will be confirmed against the actual KRA exports.

8. **Sales reconciliation:** Compare imported KRA sales records with Ujumu invoices and incoming M-Pesa payments to help identify sales that have not been recorded or linked correctly.

9. **Purchase reconciliation:** Compare supplier payments and recorded expenses with KRA purchase-invoice records, helping accountants find payments with missing, unmatched or inconsistent purchase evidence.

10. **Tax-record discrepancy review:** Flag missing records, unmatched payments, duplicates and amount or date differences for accountant investigation. A difference is a review flag, not an automatic finding of tax non-compliance: M-Pesa payments and eTIMS invoices represent different events and may fall in different periods.

These features are planned as report-import and reconciliation tools. They will not issue eTIMS invoices, submit tax returns or represent Ujumu as a KRA-certified integrator.

### Accountant and client workflows

11. **Client document-request refinements**\
    The development build now supports scoped, expiring upload-only links for statements, invoices and supporting evidence. A full logged-in client inbox, period dashboard and request-status workspace remain planned.

12. **Monthly close tasks and statutory reminders**\
    Create period-based checklists, assign work and track configurable tax and payroll deadlines. Reminders are workflow aids, not tax advice or automatic filing.

13. **Practice workload dashboard**\
    See the status of every client close, assigned staff, outstanding documents, overdue tasks and reviewer queues.

14. **Month review, approval and period locking**\
    Let preparers submit a completed month for review. Authorised reviewers can approve and lock it, with audited, permission-controlled reopening.

15. **Reusable close templates and expanded client portal**\
    Reuse checklists for each accounting period and extend the current upload-only link page into a logged-in client view of outstanding requests and submissions.

### Multi-account and platform capabilities

16. **Multi-branch and multi-till management**\
    Organise branches, assign M-Pesa payment accounts, restrict staff access by branch and produce branch-level or consolidated reports.

17. **Notification preferences and automatic delivery**\
    A development-only backend foundation exists for notification preferences and delivery status. The preferences UI is available, but automatic event triggers and production sender configuration remain to be completed. WhatsApp delivery depends on an approved Business Platform/provider connection and may incur messaging charges.

18. **Public API and outbound webhooks**\
    Initial database schema foundations exist, but public API-key authentication, versioned API routes, endpoint management, signed delivery worker, rate limits and documentation remain to be implemented.

19. **Bank reconciliation and direct accounting connections**\
    Development CSV reference exports are available for QuickBooks Online, Xero, Sage and Zoho Books. Provider-certified import templates, OAuth connections, live synchronisation and bank reconciliation remain planned.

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
