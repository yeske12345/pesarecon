# Ujumu Feature Space Architecture & Band 1 Delivery Plan

**Purpose:** Establish the product information architecture for the consolidated 35-feature roadmap before resuming implementation.
**Working branch:** `beta-build`
**Status:** Planning baseline for Band 1 implementation
**Product boundary:** Accountant-first financial operations and month-end workspace for Kenyan accounting practices.

## Current implementation status (2026-12-06)

This document began as the 35-feature planning architecture. The current development tree has subsequently delivered recurring invoice templates with explicit manual DRAFT generation, separate exception-evidence uploads, a common private local-file storage adapter, and an initial one-to-one bank evidence-matching workflow. The latter is intentionally narrower than full bank reconciliation: it links exact full amounts from bank credits to invoices or bank debits to expenses, with manual confirmation, audit and period-lock protection. Branch entities/branch-scoped financial access, a logged-in client workspace and full general-purpose bank reconciliation remain incomplete. See docs/QA/MASTER_QA_PLAN.md for current tested status and exact limitations.

## 1. Product architecture decision

Ujumu must distinguish two scopes throughout the application:

1. **Practice scope:** the accounting practice and all client businesses the signed-in member is authorised to access.
2. **Client scope:** one selected business, with its own financial records, reconciliation settings, branches/accounts, documents and close period.

A workspace-wide aggregate must never be implemented by loading every client's records into the browser and summing them there. Practice summaries and activity must be aggregated server-side, filtered to the member's authorised businesses, and returned as purpose-built DTOs.

Do not create 35 standalone pages. Give each user job a clear home, and place supporting controls in context.

## 2. Proposed navigation and spaces

### A. Practice HQ
The default landing space for accountant users.

Tabs:
- **Overview:** portfolio health, current-period progress, money awaiting review, open exceptions, overdue work and next actions.
- **Clients:** searchable client portfolio with status, last activity, period and assigned owner.
- **Work queue:** cross-client work grouped by due date, priority, preparer and reviewer.
- **Activity:** auditable practice-wide activity feed with business, actor, event, action and date filters.
- **Analytics:** portfolio-wide trends and client comparisons, with CSV export.

The existing Accountant Operations page is the starting point for this space. Expand and reorganise it rather than creating a competing dashboard.

### B. Client workspace
A persistent selected-client context with a clear client identity, period selector and business switcher.

Tabs / work areas:
- **Overview:** client status, data freshness, payment accounts, period progress and useful next actions.
- **Money:** statement imports, transactions, reconciliation runs, exceptions and payment allocations.
- **Receivables:** customers, invoices, customer statements, reminders, ageing and recurring invoices.
- **Expenses:** expense register, receipts, recurring expense templates, budgets and cash-flow view.
- **Documents & close:** document requests, uploads, close checklist, evidence, review and lock state.
- **Reports:** client-level exports, report history and print-ready outputs.
- **Settings:** payment accounts/branches, team access where permitted, matching settings and client-specific preferences.

Current pages remain useful foundations. Do not rebuild working transaction, import, invoice or exception workflows just to match the new information architecture. Move navigation and add contextual links where needed.

### C. Reconciliation control room
A focused surface inside the selected client's Money area.

Sections:
- Run reconciliation and inspect the latest run.
- Review matched, suggested, unmatched and excluded records.
- Configure the client's matching evidence/settings.
- Schedule recurring runs and inspect prior schedule outcomes.
- Perform explicit bulk actions on selected eligible exceptions.
- Inspect run snapshots and audit history.

Bulk actions must remain visible as selected-record actions, not a separate global feature page. Destructive or financial actions require a confirmation summary and per-record result.

### D. Report Studio
A distinct report configuration area reachable from Reports and Workspace Settings.

Sections:
- Practice identity: display name, approved accent colour and footer.
- Brand preview: preview the actual PDF header, table and footer before saving.
- Report catalogue: reconciliation summary, outstanding invoices, unallocated payments, activity/audit trail and future templates.
- Export history and client/practice scope.

Branding is workspace-level; client financial data and report filters remain business-scoped. Do not fetch arbitrary remote logo URLs. A future uploaded logo must use private, validated storage.

### E. Automation & connections
A small operations area for recurring jobs and integrations.

Sections:
- Reconciliation schedules (initially explicit Run now if no reliable durable worker is available).
- Notification preferences and delivery history.
- API keys/webhooks when implemented.
- Bank/accounting/Daraja connections only when their security and provider requirements are satisfied.

Do not expose a decorative scheduler that promises automation when no worker is running. A schedule is only "automatic" when there is a durable, monitored execution mechanism.

### F. Client collection portal (future separate surface)
A deliberately separate mobile-first, no-login upload route for clients. It must not expose the accountant application shell or any other client data. Access is through narrowly scoped, expiring, revocable upload tokens.

## 3. Consolidated 35-feature map

This inventory normalises the current Coming Soon register, Product Roadmap and the previously agreed Band 1 work. Related capabilities are grouped into their natural product space. Status describes the working tree at the planning checkpoint, not a production release claim.

| # | Feature | Primary space | Best placement |
|---:|---|---|---|
| 1 | Custom-branded PDF reports | Report Studio | Workspace branding + report preview |
| 2 | Client activity monitoring | Practice HQ | Activity tab; client-filtered view |
| 3 | Practice-wide reporting and analytics | Practice HQ | Analytics tab and portfolio exports |
| 4 | Customer aliases and reference normalisation | Client workspace | Customer profile and customer list |
| 5 | Client-specific reconciliation settings | Reconciliation control room | Client settings, with safe defaults |
| 6 | Bulk reconciliation and exception resolution | Reconciliation control room | Selection toolbar in run results and Exceptions |
| 7 | Recurring reconciliation schedules | Automation & connections | Client schedule list and run history |
| 8 | Multi-branch and multi-till management | Client workspace | Branches & payment accounts |
| 9 | Email/WhatsApp discrepancy notifications | Automation & connections | Notification rules, preferences and delivery log |
| 10 | Public API and webhooks | Automation & connections | Developer settings, credentials and event subscriptions |
| 11 | Mobile document and exception evidence upload | Client collection portal | Mobile upload and scoped evidence submission |
| 12 | Branded PDF invoices | Receivables | Invoice detail, preview and download |
| 13 | Customer account statements | Receivables | Customer profile and statement export |
| 14 | WhatsApp-ready payment reminders | Receivables | Invoice/customer action, copy/share message |
| 15 | Recurring invoices | Receivables | Monthly/quarterly/annual templates and manual idempotent draft generation; no automatic issuance |
| 16 | Payment ageing and credit control | Receivables | Ageing view, customer risk and payment promises |
| 17 | Expense register and receipt attachments | Expenses | Expense list, detail and private evidence |
| 18 | Recurring expense templates | Expenses | Templates producing reviewable drafts |
| 19 | Budgets and spending categories | Expenses | Budget overview and variance detail |
| 20 | Cash-flow calendar | Expenses | Calendar of due invoices and estimated bills |
| 21 | eTIMS sales report import | Documents & close | Evidence import and validation |
| 22 | Sales reconciliation | Documents & close | Compare sales evidence with invoices/payments |
| 23 | eTIMS purchase report import | Documents & close | Evidence import and validation |
| 24 | Purchase reconciliation | Documents & close | Compare purchase evidence with expenses/payments |
| 25 | Tax-record discrepancy review | Documents & close | Review queue; differences are not tax findings |
| 26 | Secure client document-request links | Documents & close | Request builder scoped to client and period |
| 27 | Monthly close tasks and statutory reminders | Documents & close | Period checklist and configurable due dates |
| 28 | Practice-wide close/workload matrix | Practice HQ | Work queue and client portfolio status |
| 29 | Month review, approval and period locking | Documents & close | Preparer submission and reviewer approval |
| 30 | Reusable close templates | Documents & close | Template library and period generation |
| 31 | Client collection portal | Client collection portal | Client upload landing and request status |
| 32 | Bank statement reconciliation | Client workspace | Money area, beside M-Pesa reconciliation |
| 33 | Accounting exports/integrations | Automation & connections | Export profiles first; verified integrations later |
| 34 | Safaricom Daraja C2B integration | Automation & connections | Payment-source connection, only after onboarding/security |
| 35 | OCR and advanced anomaly detection | Documents & close / Reconciliation | Evidence extraction and review suggestions, never silent posting |

## 4. Band 1: implementation plan and screen contracts

Band 1 is the seven capabilities in rows 1–7. The current working tree already contains partial backend/schema work for several of them. Preserve and finish that work; do not blindly scaffold a second implementation.

### 1. Custom-branded PDF reports
**Space:** Report Studio.
**UI:** Practice identity panel, live preview, accent colour control, practice name and footer note; a compact "Applied to reports" indicator.
**Existing foundation:** Four PDF report types already exist. The in-progress branch adds workspace branding storage, API and PDF decoration.
**Acceptance:** Workspace owner can save and preview branding; all four reports render correctly; no arbitrary remote image fetch; branding does not leak between workspaces.

### 2. Client activity monitoring
**Space:** Practice HQ → Activity.
**UI:** Filterable activity ledger with date range, client, actor, action category and entity; readable event detail drawer; CSV export only if the API supports the same filters.
**Existing foundation:** `audit_events` already exists. The in-progress branch adds a workspace activity endpoint/repository.
**Acceptance:** Events are scoped to accessible businesses; actor and business labels are safe; filters/pagination work; no sensitive payloads or secrets are exposed.

### 3. Practice-wide reporting and analytics
**Space:** Practice HQ → Analytics.
**UI:** Portfolio summary, trend area, client comparison table, date range and client filters; link each insight to the relevant client workspace.
**Existing foundation:** Per-business Insights exists. The in-progress branch adds server-side practice analytics and CSV export.
**Acceptance:** Aggregation is server-side and tenant-safe; totals reconcile to business-level source data; empty and partial-access states are clear.

### 4. Customer aliases and reference normalisation
**Space:** Client workspace → Receivables → Customer.
**UI:** Manage aliases from customer detail; display aliases as secondary identifiers in customer lists/search; show duplicate/ambiguous warnings.
**Existing foundation:** Customer external reference exists. The in-progress branch adds a separate alias table, endpoints and weak matching evidence.
**Acceptance:** Aliases are business-scoped, unique after normalisation and audited. Alias evidence may suggest a candidate but must not become an exact receipt match or independently trigger allocation.

### 5. Client-specific reconciliation settings
**Space:** Client workspace → Money → Reconciliation settings.
**UI:** A focused settings panel with grouped evidence toggles, score threshold and an explanation of what changing each setting affects; clearly show defaults and last-updated actor/time.
**Existing foundation:** Matching engine accepts settings and stores a run snapshot; in-progress branch adds DB persistence and API routes.
**Acceptance:** Defaults preserve current safe matching behaviour; each run retains its settings snapshot; settings do not cross client boundaries; no toggle bypasses human review or financial invariants.

### 6. Bulk reconciliation and exception resolution
**Space:** Reconciliation results and Exceptions.
**UI:** Row selection, selected count, contextual action bar, confirmation preview, progress/result summary and failed-record retry path.
**Existing foundation:** Existing exception actions and audit events; in-progress branch adds a bulk exception endpoint/idempotency records.
**Acceptance:** Explicit IDs only, bounded batch size, permission checks per record, idempotency, transactional financial writes and per-record outcomes. Do not make uncertain candidate matches auto-acceptable through bulk operations. Bulk reconciliation must be implemented as a distinct safe workflow, not inferred from bulk exception resolution.

### 7. Recurring reconciliation schedules
**Space:** Automation & connections → Schedules, linked from client Reconciliation.
**UI:** Schedule list, create/edit form, timezone, cadence, next run, last result, pause/archive and Run now.
**Existing foundation:** In-progress branch adds schedule schema, domain calculation, durable run records and runner code.
**Acceptance:** Timezone-aware next-run calculation; safe claiming/locking; unique schedule-run records; visible failure outcomes; no false promise of background execution. Until a reliable worker is installed, label schedules as saved/planned and offer explicit Run now only.

## 5. Shared design system for these spaces

Use the existing Ujumu visual language and current sidebar/header rather than introducing a second design system.

- Every page has one clear page title, a one-line purpose, a primary action and contextual breadcrumbs/client identity.
- Keep practice-wide and client-specific data unmistakably labelled. Show the selected client and period on every client-scoped view.
- Use compact metric summaries only when they lead to an actionable table, chart or work queue.
- Tables need useful filters, visible result counts, sensible empty/loading/error states, row-level actions and keyboard-accessible selection.
- Detail and edit flows should use drawers/dialogs for short tasks and dedicated pages for substantial workflows.
- Forms explain consequences for matching, financial operations, schedule execution and locking.
- Use preview-before-save for branding, imports, bulk actions and period templates.
- Responsive layouts must preserve actions and context on mobile; do not merely squeeze a wide desktop table.
- Maintain consistent status semantics for matched, suggested, unresolved, overdue, in-review, approved and locked.
- Charts must have clear units, periods, empty states and links to the records behind them.

## 6. Delivery sequence

1. **Preserve and inspect the current tree:** keep all unrelated uncommitted auth/security, workspace, CI, preview and patch changes untouched. Do not commit, push or deploy.
2. **Complete the Band 1 foundation:** inspect partial schema/API work, fix schema/query/permission gaps, generate a new migration without rewriting applied migrations, then add focused API and database tests.
3. **Build the new practice spaces:** wire Activity and Analytics into Practice HQ; organise Report Studio branding in an intentional preview-first workflow.
4. **Build client-context controls:** add aliases to customer detail and matching settings to the selected client's reconciliation settings.
5. **Complete operational actions:** add safe bulk UI/API and schedule UI; expose Run now unless an actual durable worker is verified.
6. **Verify in one pass:** migration generation/check, API and reconciliation tests, workspace typecheck, frontend build, focused browser tests, then full regression where practical.
7. **Inspect the finished diff:** report each of the seven as complete, partial or blocked, and list any of the remaining 28 as not yet implemented. Do not imply release readiness.

## 7. Explicit non-goals for Band 1

- Do not create a separate top-level page for every one of the seven features.
- Do not replace existing imports, transactions, invoice, reconciliation or exceptions screens.
- Do not implement a recurring worker that is only simulated by a UI timer.
- Do not let aliases, scores or bulk operations weaken deterministic financial controls.
- Do not start Daraja, automated WhatsApp sending, public API credentials or client upload links as part of this batch.
- Do not alter subscription billing or plan enforcement in this feature batch.

## 8. Planning checkpoint

The current navigation has separate entries for Dashboard, Businesses, Invoices, Customers, M-Pesa Statements, Transactions, Reconciliation, Bank & eTIMS, Exceptions, Reports, Insights, Settings and Pricing. The new architecture consolidates these into clear practice/client contexts while preserving the underlying working pages and URLs where possible.

The prior Band 1 implementation attempt was paused after creating partial schema, reconciliation engine, API and report work. No database migration for those new tables had yet been confirmed at the checkpoint. All of that work is uncommitted and must be reviewed before continuing.

---

# Band 2: Receivables & Collections delivery plan

**Original Band 2 scope:** branded PDF invoices (#12), customer account statements (#13), WhatsApp-ready payment reminders (#14) and payment ageing with manual payment promises (#16). Recurring invoices (#15) were initially deferred, then delivered in the 2026-12-06 finalisation pass as a separate, reviewed draft-generation workflow.

**Data reality:** an invoice stores a description and a total amount in integer minor units. It has no line items, quantity, tax/VAT, discount or terms fields. PDFs and statements must not invent them. Payment position is always derived from allocations minus allocation reversals.

## Plan and checklist

- [x] Plan recorded before implementation.
- [x] Schema: `payment_promises` (business/customer scoped, optional invoice link, positive KES minor-unit amount, promised date, note, OPEN/KEPT/BROKEN/CANCELLED lifecycle, created/updated/completed audit metadata) plus a composite invoice/customer/business uniqueness guarantee. New migration only; no applied migration is edited.
- [x] Invoice PDF: authenticated business-scoped download using the existing dependency-free PDF approach, real business/customer/payment-account data, no remote assets, safe filename.
- [x] Customer statement: event-based statement service (invoice debits, allocation credits dated by transaction time with allocation fallback, reversal debits), opening/period/closing balances, typed DTO, CSV and PDF exports with formula-injection protection and private/no-store headers.
- [x] Payment reminders: server-generated message from the real invoice position, copy-to-clipboard and `wa.me` share link, no automatic sending, safe phone normalization, disabled reason when no phone, paid/void invoices ineligible.
- [x] Ageing: server-side read model using reversal-aware outstanding amounts, client business timezone for "today", current/1-30/31-60/61-90/90+/no-due-date buckets, customer exposure and invoice detail.
- [x] Payment promises API/UI: list, create, update and explicit status transitions with row locks, optimistic expected-status checks and audit events. Promises never change invoice balances.
- [x] UI placement: invoice PDF/reminder actions in the invoice register; statement and promises in the customer profile; ageing as a tab in Invoices.
- [x] Recurring invoices (#15): business/customer-scoped template CRUD; monthly, quarterly and annual date calculation with month-end anchor preservation; manual idempotent DRAFT generation; explicit human issue action; immutable draft snapshots; audit and locked-period enforcement. DRAFTs are excluded from allocations, reconciliation, receivables, cash-flow and reminders. No automatic sending or scheduled issuance.
- [x] Tests: pure domain, PDF render, API route authorization, PostgreSQL integration (statement math, ageing, promises, isolation), and web component tests.
- [x] Verification: typecheck, build, db:check, git diff --check, full test suite, focused browser smoke where practical.

## Explicit non-goals for Band 2

- No automatic recurring invoice issuance/sending or scheduler; each draft is manually generated and explicitly issued. Expenses, multi-branch work, automated WhatsApp delivery, public API background jobs and integrations were outside the original Band 2 scope.
- No line-item/VAT/discount model is introduced just to make an invoice PDF look conventional.
- No promise automatically marks itself KEPT/BROKEN from an allocation, and no promise creates or reverses an allocation.
- No production migration or release is part of this work.

## Band 2 completion status

| # | Feature | Status | Notes |
|---:|---|---|---|
| 12 | Branded PDF invoices | COMPLETE | Authenticated business-scoped PDF from the recorded invoice description and total. No line items, quantity, VAT or terms are invented. |
| 13 | Customer account statements | COMPLETE | Event-based statement with opening/period/closing balances, JSON DTO, CSV and PDF exports, date-range validation and customer/business isolation. |
| 14 | WhatsApp-ready payment reminders | COMPLETE | Server-generated message, copy to clipboard and `wa.me` share link. Nothing is sent automatically; paid/void invoices are not eligible. |
| 16 | Payment ageing and credit control | COMPLETE | Server-side ageing buckets (including a separate no-due-date bucket) and manual, audited OPEN/KEPT/BROKEN/CANCELLED payment promises. Promises never change invoice balances. |
| 15 | Recurring invoices | COMPLETE IN DEVELOPMENT | Monthly/quarterly/annual templates and manual idempotent draft generation; explicit issuance only; no automated sending or scheduler. |

**Limitations recorded honestly:** no automated WhatsApp delivery, no invoice line items or tax fields (the data model does not store them), no promise auto-reconciliation against allocations, and no production release or deployment. Recurring invoices (#15) are implemented locally as reviewed drafts; automatic issue/send remains out of scope.

## Band 2 migration and operational rollback

Migration `0022_crazy_echo.sql` is additive: it creates `payment_promises` and adds the composite uniqueness guarantee on `invoices (business_id, customer_id, id)` that lets a promise reference only an invoice belonging to the same business and customer. It does not rewrite or delete existing data.

Forward-release rollback strategy (documented, not executed here):

1. Stop promise writes and deploy the previous application version.
2. Preserve `payment_promises` data in a reviewed export before any schema change.
3. In a new, reviewed rollback migration, drop `payment_promises` first, then the `invoices_business_customer_id_id_unique` constraint. Never edit migration 0022 after it has been applied.
4. Do not delete financial records as part of rollback. Restore from a taken backup only if data loss has actually occurred and has been approved.


# Band 3: Expenses & Cash Flow implementation

**Scope:** roadmap items #17–20. The implementation is present in the local beta-build development tree and has passed the workspace regression suite, typecheck, production build, Drizzle schema check and git diff --check. This is not a production release.

| # | Feature | Status | Delivery notes |
|---:|---|---|---|
| 17 | Expense register and receipt attachments | COMPLETE | Business-scoped expense records, filters, lifecycle actions, private validated receipts and authenticated retrieval/removal |
| 18 | Recurring expense templates | COMPLETE | Weekly/monthly/quarterly/annual templates; explicit manual generation of PLANNED drafts; transaction-safe unique occurrence identity |
| 19 | Budgets and spending categories | COMPLETE | Per-business default/custom categories and monthly budgets; actual spend counts RECORDED and PAID only |
| 20 | Cash-flow calendar | COMPLETE | Expected collections use outstanding invoice balances after effective allocations and reversals; expected outflows include PLANNED/RECORDED bills; overdue and undated items remain visible |

## Band 3 financial and operational boundaries

- KES only; positive integer minor units.
- PLANNED is an expected bill, RECORDED and PAID count as actual budget spend, and VOID is excluded. PAID is excluded from expected outflows.
- Cash-flow is an estimate based on invoice due dates and recorded bill due dates, not a bank balance or a guarantee. Payment promises and recurring templates are not counted as cash.
- Recurring expense generation is explicitly user-triggered. No always-on background worker or automatic bill payment is claimed.
- Receipt storage is private and business-scoped, with file signature checks and authenticated access. No public/static receipt URLs are exposed.
- No M-Pesa debit-to-expense auto-matching, double-entry ledger, tax calculation/filing, eTIMS transmission or multi-currency support was included in Band 3. Recurring invoices (#15) were subsequently delivered as a separate, manual draft-generation workflow.
- Migration 0023_clean_alice.sql is additive and was applied only to the local development database. Never edit an applied migration; any future schema change must use a new reviewed migration.


---

# Band 5: Monthly Close & Practice Workflow implementation status

**Status:** Implemented in the local development tree; not production-released. See `BAND5_MONTHLY_CLOSE_PLAN.md` for the delivery contract and caveats.

| Roadmap feature | Development delivery |
|---|---|
| #27 Monthly close tasks and statutory reminders | Period task snapshots, priorities, due dates, assignees, notes, TODO/IN_PROGRESS/BLOCKED/COMPLETED states and overdue workload. Statutory dates are configured by the practice, not hard-coded. |
| #28 Practice-wide close/workload matrix | Server-side period/client/staff/status view with task progress, blocked, overdue, unassigned and next-due counts, scoped to the user's authorised clients. |
| #29 Month review, approval and period locking | Preparer submission, independent reviewer approval or reasoned return, owner lock, reasoned reopen, audit and database-level dated-write guards. |
| #30 Reusable close templates | VAT-registered, non-VAT and payroll-only starter checklists; practice custom templates; immutable per-period task snapshots and idempotent generation. |

The existing Accountant Operations month-end overview was extended rather than duplicated. Existing financial imports and reconciliation remain the source-of-truth workflows. Checklist completion does not silently post, reconcile or change financial records.

A period in READY_FOR_FILING, APPROVED or CLOSED rejects dated financial source mutations. A reviewer may request changes; a workspace owner/admin may reopen a closed period with a reason. The lock applies at PostgreSQL trigger level and is tested against raw invoice writes, not only API validation. The development migration was applied only to local `pesarecon_dev`.

Known release boundary: production migration/release has not been performed; source-format validation, independent security review, operational backup/restore and production deployment controls remain part of release hardening.
