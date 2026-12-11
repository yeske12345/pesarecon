# Ujumu Product Roadmap

## Current delivery snapshot (2026-12-06)

The status below supersedes earlier dated baseline summaries in this document.

**Delivered locally and covered by tests:** Bands 1–5 foundations; M-Pesa and invoice imports; customer/invoice and receivables workflows; evidence-based reconciliation; partial/split allocations and reversals; exceptions and audit; reports/exports; expenses, budgets and cash-flow estimates; eTIMS/bank import and evidence review; monthly-close tasks, practice matrix and period locks; upload-only client document requests; API-key/read-only API and webhook foundations; OAuth connection/health-check foundations.

**Recurring invoices:** delivered locally as template-managed monthly, quarterly and annual instructions with manual idempotent draft generation and explicit issuance. They are not automatically issued or sent.

**Additional delivery in this finalisation pass:** PostgreSQL-shared rate limiting for authentication, public API and public upload endpoints; atomic outbox writes for reconciliation completion/aggregate exceptions, exception assignment and document-request creation; webhook retry-cap recovery; auditable terminal failure for overdue-document notifications; monthly/quarterly/annual recurring-invoice templates with idempotent DRAFT generation; separate exception-evidence uploads; a unified private local-file storage adapter; one-to-one human-confirmed bank-to-invoice/expense evidence matching; and a durable reconciliation schedule worker with stale-run recovery and a supervised CLI entrypoint. See docs/QA/MASTER_QA_PLAN.md for the tests and exact boundaries.

**Not complete:** branch entities and branch-level access/reporting; distinct exception evidence upload; general-purpose bank reconciliation; logged-in client inbox; accounting-provider financial record synchronisation; Daraja C2B; OCR/advanced anomaly detection.

**Partial / external acceptance required:** production deployment/supervision for the implemented reconciliation schedule worker; production email/WhatsApp sending; eTIMS real-format validation; sales/purchase reconciliation with accountant UAT; tax discrepancy workflow (review flags only); client upload portal (not a logged-in workspace); bank evidence imports (not full bank reconciliation); provider OAuth and reference CSV exports (not financial sync).

The current development tree is not a production release. Real customer data must remain out of scope until the external gates are completed. No commits, pushes, merges or deployments were made during the 2026-12-06 finalisation pass.


**Updated:** 2026-11-30  
**Working branch:** `beta-build`  
**Purpose:** Consolidate the remaining controlled-beta work and the proposed product evolution into one executable backlog.

## Product direction

Position Ujumu as the **monthly-close and client-document workspace for Kenyan accounting practices**. The existing M-Pesa import, reconciliation, exception and audit capabilities become the financial-preparation engine inside each client’s monthly close.

The product promise is to help a small accounting practice collect evidence, prepare statements, track exceptions and statutory tasks, and review/sign off each client’s month without scattering the work across WhatsApp, spreadsheets and folders.

This direction is a product hypothesis. Validate it with working accountants before committing to expensive integrations or a broad practice-management feature set.

## Current implementation baseline

The local `beta-build` branch already contains:
- Authentication, multi-practice workspaces, invitations, workspace roles and client-level permissions.
- Client businesses, payment accounts, customer and invoice management.
- CSV/XLSX M-Pesa and invoice imports with validation, provenance and duplicate review.
- Reconciliation runs, evidence-based suggestions, exception workflows, allocations, partial/split payments, overpayments and reversals.
- Audit history, business-scoped dashboard summaries and CSV/XLSX exports.
- Synthetic demo data, PostgreSQL migrations, CI configuration, backup/restore rehearsal and a production-build browser smoke.

The last recorded full verification was 236 tests passing with zero skips, plus 19 browser smoke checks and an 18-check financial API acceptance journey. These are historical results, not a fresh release sign-off.

## Historical proposed backlog (2026-11-30, superseded by the current delivery snapshot above)

The following list is retained for context. Some items were subsequently delivered; use the dated current delivery snapshot above and MASTER_QA_PLAN.md for actual remaining work.

### Historical P0. Finish controlled-beta release hardening

1. Run a fresh full workspace verification on the current working tree.
2. Extend browser E2E to submit and verify the complete financial journey: partial payments, split allocation, overpayment, exception resolution, imported reversal linking and allocation reversal.
3. Perform an independent security review of authentication/session handling, CSRF/origin checks, rate limiting, upload/storage paths, tenant isolation and role boundaries.
4. Verify production-like HTTPS, secure cookies, session expiry/revocation and deployment configuration.
5. Rehearse backup and restore from the actual release candidate, including private uploaded files.
6. Run GitHub Actions on the release branch after the branch is deliberately published.
7. Complete data-protection applicability, retention, processor/controller, operator and pilot-consent decisions before any real client data is used.
8. Prepare deployment, rollback, monitoring and pilot-support procedures. Do not deploy or publish without an explicit release decision.

### P1. Build the monthly-close workflow

1. **Practice-wide close matrix:** one row per client business; columns for documents requested, statements uploaded, statement review/exceptions, statutory tasks and partner sign-off. Show owner/preparer, due date, status and completion.
2. **Close periods and client checklists:** create a monthly close for a business, with editable tasks, assignees, due dates, notes, evidence links and explicit status transitions.
3. **Recurring templates:** VAT-registered SME, non-VAT SME and payroll-only starting templates. Generate the next period idempotently. Do not rely on a browser being open for scheduled generation.
4. **Kenyan statutory task templates:** configurable reminders and due dates for applicable PAYE/payroll and VAT/WHT work. Dates and applicability must be configurable and reviewed, not hard-coded as tax advice.
5. **Client close workspace:** a focused view combining checklist, uploaded evidence, statement preparation, exceptions, assigned work and review history.

### P1. Client document collection

1. Generate scoped, random, expiring upload links for a specific business, close period and requested document.
2. Store only token hashes; support revocation, expiry, rate limiting and one-time or explicitly bounded use.
3. Provide a mobile-first no-login upload page for PDF, CSV, XLSX and receipt images, with strict type/size validation and private storage.
4. Link each uploaded file to its checklist item and audit the upload. Never expose storage paths or allow a token to read other client files.
5. Add a WhatsApp-ready request message that copies the secure upload link. Sending messages automatically is not required for the first version.

### P1. Connect existing financial tools to the close

1. Embed the existing M-Pesa statement importer and reconciliation workflow inside the selected client’s close period.
2. Surface unmatched, ambiguous, duplicate, reversal and missing-evidence cases as close tasks.
3. Add an eTIMS evidence-review checklist for missing/invalid supporting invoice references. Do not claim direct KRA integration or automated tax verification.
4. Add clean CSV export profiles for Excel, QuickBooks Online and Zoho Books, based on verified import formats.
5. Add a preparer “Ready for review” action and partner “Approve and lock month” action. Locking must be enforced by the API/database, auditable, and reversible only through a privileged, reasoned, audited reopen action.

### P2. Commercial and operational polish

- Email delivery for workspace invitations and client upload notifications.
- In-app reminders and a due-date/overdue view.
- Practice subscription billing and plan limits, after pricing validation.
- Usage/retention controls, support diagnostics and onboarding.
- Additional bank statement formats and integrations only when requested by pilot practices.

## Deliberately out of scope before product validation

- Full general ledger, double-entry accounting or financial statements.
- Live Safaricom Daraja integration, STK Push or payment initiation.
- Direct KRA/eTIMS system integration or automated tax filing.
- PDF statement OCR as a substitute for reliable source exports.
- A native mobile app, microservices, Kubernetes, Redis or an elaborate workflow engine.
- AI matching that bypasses evidence thresholds or human review.

## Additional customer-facing feature backlog

These are proposed product capabilities, not claims about the current implementation. The pricing page allocates them to the intended plans; subscription billing and entitlement enforcement remain inactive.

### Quick wins: build after beta hardening

1. **Branded PDF invoices (Starter):** render existing invoice records as downloadable, printable PDFs with business/customer details, line items, due date and payment instructions.
2. **Customer account statements (Starter):** date-filtered statement of invoices, payments, credits/reversals and current balance, with PDF/CSV export.
3. **WhatsApp-ready payment reminders (Starter):** generate a customer-specific message from the current outstanding balance and invoice details; copy/share only, no automated sending initially.
4. **Expense register and receipt attachments (Starter):** record supplier, category, date, amount, notes and private receipt files. Keep expense tracking distinct from a full double-entry ledger.
5. **Recurring invoice automation (future):** optional background draft preparation, due-date reminders and workflow automation. The current development build supports manual idempotent draft generation and explicit issue action; automatic issuing/sending is not part of the product.
6. **Recurring expense templates (Starter):** prepare repeating expense entries for review, never silently post accounting entries.
7. **Budgets and spending categories (Professional):** monthly category limits with actual-versus-budget summaries, based on recorded expenses.
8. **Cash-flow calendar (Professional):** timeline of invoice due dates, expected collections and manually entered upcoming bills; label projections as estimates.
9. **Payment ageing (Professional):** configurable ageing buckets for outstanding invoices and customer balances.
10. **Client document-request links (Professional):** scoped, expiring, revocable upload links with hashed tokens, private storage, strict file validation and audit events.
11. **Monthly close tasks and statutory reminders (Professional):** configurable templates, assignees and due dates; avoid hard-coded tax advice or automatic filing.
12. **Practice workload and client-close overview (Practice):** portfolio-wide status, staff assignments and reviewer queues.
13. **Month review, approval and locking (Practice):** server-enforced lock and privileged, reasoned, audited reopen.
14. **Client collection portal and reusable close templates (Practice):** mobile-first uploads, evidence checklist and repeatable period setup.

### Later / integration-dependent add-ons

- Automated email delivery and notifications.
- WhatsApp Business API sending.
- Safaricom Daraja and STK Push, subject to production onboarding.
- KRA eTIMS connectivity through an appropriately approved integration route.
- Advanced OCR/document extraction with human review.
- Extra storage, seats, client businesses, custom reports and assisted migration.

## Execution sequence

| Phase | Deliverable | Exit condition |
|---|---|---|
| 0 | Baseline verification and release-gap refresh | Current tests/builds/migrations checked; local changes preserved |
| 1 | B10 release hardening | Browser, security, restore, privacy and deployment gates evidenced |
| 2 | Close workflow foundation | Close-period/task schema, API contracts and tests reviewed |
| 3 | Close matrix and client workspace | Real API-backed close status; no demo-only task state |
| 4 | Recurring templates and statutory tasks | Idempotent period generation and configurable deadlines |
| 5 | Secure client upload links | Token, upload, storage, audit and isolation tests pass |
| 6 | Financial workflow integration | Imports/reconciliation/exceptions are linked to close tasks |
| 7 | Partner review and lock | Server-enforced approval, lock and audited reopen |
| 8 | Export profiles and pilot validation | Accountant-tested exports and feedback-driven fixes |

## Implementation constraints

- Preserve existing uncommitted work in `Sidebar.tsx`, `card.tsx`, `index.css` and `folio-preview.png`; do not reset or overwrite it.
- Keep `main`, the separate backend-foundation worktree, PostgreSQL data and Docker volumes untouched.
- Do not rename the local repository, GitHub repository, database, role or volume as part of feature work. Treat identity cleanup as a separate, backed-up migration.
- No commit, push, merge, public deployment or real-client-data migration without explicit approval.
- Keep dependencies and infrastructure lean. Implement one bounded phase at a time, batching related work and verifying each phase.


## Execution checkpoint: 2026-11-30

- Roadmap written to the repository without touching the existing uncommitted sidebar/card/CSS work or the sample preview image.
- Baseline verification: 262 workspace tests passed with zero skips; typechecks, builds and Drizzle check passed.
- Hardened probabilistic matching against false positives from shared generated reference suffixes; regression test and reconciliation package suite passed (29 tests).
- Synthetic financial API acceptance passed all 18 checks after the safeguard.
- B10 is still open. No release, commit, push, merge or deployment was performed. See `BETA_PROGRESS.md` for the exact evidence and remaining release gates.


## Market research notes

- Kenyan accounting products already compete on full ledgers, eTIMS invoicing, M-Pesa collection/reconciliation and payroll (for example Zoho Books, TallyPrime, Smartbuuks and Sync). Ujumu should not try to win by rebuilding a weaker general ledger.
- The proposed wedge is the practice's work orchestration layer: multi-client close status, evidence requests, document collection, M-Pesa preparation, exception ownership and reviewer sign-off. Integrations/export profiles let the accountant keep their preferred ledger.
- Treat eTIMS as an integration/compliance boundary, not a checkbox. KRA documentation distinguishes its own taxpayer tools from system integration through OSCU/VSCU. Ujumu must not claim eTIMS transmission or certification until a real approved integration exists.
- Validate this wedge with 5–8 practising Kenyan accountants before implementing deep ledger, payroll, Daraja or KRA integrations.
