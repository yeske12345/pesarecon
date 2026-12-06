# Ujumu
## Quality Assurance & Development Tracker

**Document:** QA_TRACKER.md  
**Version:** 0.1  
**Status:** Active tracking document

---

# 1. Purpose

This document tracks Ujumu development progress and quality.

Every milestone must have:
- Defined deliverables.
- Implementation tasks.
- Acceptance criteria.
- Required tests.
- Known issues.
- A clear completion decision.

A feature is not complete simply because it appears to work in the browser.

# 2. Status Definitions

| Status | Meaning |
|---|---|
| NOT STARTED | Work has not begun |
| IN PROGRESS | Currently being implemented |
| REVIEW | Implementation exists and needs inspection |
| TESTING | Under active verification |
| BLOCKED | Cannot proceed because of an unresolved issue |
| PASSED | Acceptance criteria and required tests pass |
| DEFERRED | Intentionally postponed |
| FAILED | Tested and found not to meet requirements |

# 3. Development Rules

1. Implement one bounded milestone at a time.
2. Inspect Copilot's changes before proceeding.
3. Run the relevant tests after each implementation phase.
4. Do not mark features complete based on visual appearance alone.
5. Do not skip failed tests without understanding the failure.
6. Do not introduce new dependencies without a clear reason.
7. Do not expand the MVP scope without reviewing the product specification.
8. Record architectural changes in `ARCHITECTURE.md`.
9. Record schema changes through Drizzle migrations.
10. Update this tracker as work progresses.

# 4. Milestone Overview

| Milestone | Description | Initial status |
|---|---|---|
| M0 | Repository and development environment | NOT STARTED |
| M0.4 | Frontend testing infrastructure | PASSED |
| M0.5 | Backend foundation integration | PASSED |
| M1 | Shared foundation and database | PASSED |
| M2 | Authentication and workspace management | PASSED |
| M3 | Businesses and payment accounts | PASSED |
| M4 | M-Pesa statement imports | PASSED |
| M5 | Reconciliation engine | NOT STARTED |
| M6 | Exceptions and financial operations | NOT STARTED |
| M7 | Dashboard, reports and exports | IN PROGRESS |
| M8 | Hardening and MVP readiness | NOT STARTED |

---

# 5. Detailed Milestone Tracking

## M0: Repository and Development Environment

**Goal:** Establish a clean, reproducible development environment.

### Tasks

- [ ] Create project repository.
- [ ] Initialise pnpm workspace.
- [ ] Configure TypeScript.
- [ ] Configure ESLint.
- [ ] Configure Prettier.
- [ ] Configure Git ignore rules.
- [ ] Create `apps/web`.
- [ ] Create `apps/api`.
- [ ] Create `packages/shared`.
- [ ] Create `packages/database`.
- [ ] Create `packages/reconciliation`.
- [ ] Add initial documentation.
- [ ] Configure environment variable examples.
- [ ] Establish development scripts.
- [ ] Verify frontend starts.
- [ ] Verify backend starts.
- [ ] Verify workspace packages resolve correctly.

### Acceptance Criteria

- [ ] Clean repository structure exists.
- [ ] Dependencies install successfully.
- [ ] Frontend runs locally.
- [ ] Backend runs locally.
- [ ] TypeScript checks pass.
- [ ] Git repository contains no secrets.
- [ ] Another developer can follow the setup instructions.

**Status:** NOT STARTED

---

## M0.4: Frontend Testing Infrastructure

**Goal:** Add feature-oriented frontend tests and include them in workspace
verification.

### Completed

- [x] Configure Vitest with jsdom and React Testing Library.
- [x] Add money-formatting, dashboard/demo disclosure, navigation, state-view,
  business-form and accessibility tests.
- [x] Include frontend tests in `pnpm -r test`.
- [x] Verify frontend production build and typecheck.
- [x] Run full workspace verification: 79 tests passed across 20 files,
  including PostgreSQL integration tests against a temporary local database.
- [x] Verify migration application, API liveness/readiness and frontend
  rendering.

**Status:** PASSED

---

## M0.5: Backend Foundation Integration

**Goal:** Integrate the API and canonical backend packages without replacing
the frontend foundation.

### Completed

- [x] Integrate `apps/api` and its health/readiness endpoints.
- [x] Replace shared, database and reconciliation placeholders with backend
  foundation packages and migrations.
- [x] Align frontend preview contracts to backend enums and JSON-safe
  integer-string money.
- [x] Consolidate backend TypeScript options on the root configuration while
  retaining NodeNext module resolution.
- [x] Add root scripts and backend environment examples.
- [x] Verify workspace builds, type checks, tests, Drizzle migrations and API
  health/readiness.

**Status:** PASSED

---

## M1: Shared Foundation and Database

**Goal:** Establish the shared application foundation and PostgreSQL database.

### Tasks

- [x] Configure PostgreSQL development environment.
- [x] Configure Drizzle ORM.
- [x] Establish database connection.
- [x] Configure database migrations.
- [x] Create initial schema.
- [x] Implement shared enums.
- [x] Implement shared Zod schemas.
- [x] Establish API error conventions.
- [x] Establish structured logging.
- [x] Establish request ID handling.
- [x] Add database health check.
- [x] Add migration scripts.
- [x] Create synthetic test database setup.

### Acceptance Criteria

- [x] Application connects to PostgreSQL.
- [x] Migrations execute successfully.
- [x] Migrations work against a clean database.
- [x] Shared packages compile.
- [x] Database integration tests pass.
- [x] No credentials are committed.

**Status:** PASSED

**Verified baseline:** Drizzle schema and initial migration exist; shared contracts, API error conventions, structured logging, request IDs and health checks compile. A clean PostgreSQL 16 database was migrated and all database integration tests passed. CI workflow and local Compose setup are implemented; remote GitHub Actions execution awaits branch push. See `docs/BETA_AUDIT.md`.

---

## M2: Authentication and Workspace Management

**Goal:** Support secure user accounts and workspaces.

### Tasks

- [x] User registration.
- [x] Login.
- [x] Logout.
- [x] Password hashing.
- [x] Session creation.
- [x] Session validation.
- [x] Session revocation.
- [x] Authentication middleware.
- [x] Workspace creation.
- [x] Workspace membership.
- [x] Workspace role validation.
- [x] Protected frontend routes.

### Acceptance Criteria

- [x] Users can register and log in.
- [x] Invalid credentials are rejected.
- [x] Expired sessions are rejected.
- [x] Revoked sessions are rejected.
- [x] Unauthenticated users cannot access protected endpoints.
- [x] Workspace membership is enforced.
- [x] Authentication tests pass.

**Status:** PASSED

**Verified baseline:** Registration/login/logout/current-user service and route code, password hashing, hashed session tokens, cookie helpers and auth tests exist. The auth routes are mounted, workspace create/list/detail are membership-scoped, and the frontend supports registration/login, protected routes, workspace setup and logout. Owner membership is provisioned at workspace creation; invitations and multi-user administration are deferred. See `docs/BETA_AUDIT.md`.

---

## M3: Businesses and Payment Accounts

**Goal:** Allow accountants to manage multiple client businesses.

### Tasks

- [x] Create business with initial payment account in one transaction.
- [x] List businesses and view business details.
- [x] Edit business details.
- [x] Archive/deactivate business.
- [x] Add and list payment accounts.
- [x] Edit/deactivate payment accounts through the API.
- [x] Business membership management and role assignment UI/API.
- [x] Server-side business and workspace access enforcement on business routes.
- [x] Business-scoped database queries.
- [x] Business and payment-account isolation tests.
- [x] Business selector and real business/payment-account frontend integration.

### Acceptance Criteria

- [x] One workspace can manage multiple businesses.
- [x] Business and payment-account records remain isolated.
- [x] Payment accounts belong to the correct business.
- [x] Unauthorised users cannot access or modify business records.
- [x] Cross-workspace/business access tests pass.
- [x] Initial business and payment-account creation is atomic.

**Status:** PASSED

**Verified:** Business create/list/view/update/archive, payment-account create/list/update, member listing and role assignment are implemented. Workspace owners and business administrators can manage business access; targets must already belong to the workspace. The business directory, selector, edit/archive controls, payment-account setup and membership manager use real APIs. PostgreSQL tests cover two businesses in one workspace, account isolation, cross-workspace denial, role checks and atomic setup rollback. Full workspace verification: 107 tests passed, zero skipped; typecheck, builds, Drizzle check and diff check passed. Browser E2E coverage is deferred to B10. Workspace invitation/add-member workflow remains outside B3.

## M4: Statement and Invoice Imports

**Goal:** Import, preserve and validate M-Pesa statements and invoices.

### Tasks

- [x] CSV upload.
- [x] XLSX upload.
- [x] File extension, MIME and content validation.
- [x] Upload size, row and column limits.
- [x] Private file storage with generated names and restrictive permissions.
- [x] SHA-256 file hashing and identical-file protection.
- [x] Import batch creation and history.
- [x] CSV parsing with BOM, quoted delimiters and row-number preservation.
- [x] XLSX parsing with single-worksheet restriction and formula non-execution.
- [x] XLSX archive expansion guard.
- [x] Header-based column suggestions.
- [x] Manual column mapping.
- [x] Import preview.
- [x] Row-level validation and error reporting.
- [x] Original header and raw-row preservation.
- [x] Transaction normalization using integer minor units.
- [x] Exact receipt-code duplicate detection within a batch and across existing transactions in the business.
- [x] Explicit import confirmation and transaction-safe persistence.
- [x] Transaction-to-import-row provenance and import-confirmed audit event.
- [x] Cancel an unconfirmed import.
- [x] Potential-duplicate review for rows without receipt codes using amount, normalized phone, direction and a two-minute time window; explicit Import anyway / Skip decision required.
- [x] Invoice CSV/XLSX normalization and import (tracked and completed in B5).

### Acceptance Criteria

- [x] Valid CSV files parse and can be confirmed.
- [x] Valid single-worksheet XLSX files parse and can be confirmed.
- [x] Invalid rows are reported without creating transactions.
- [x] Original source rows remain accessible after confirmation.
- [x] Identical file uploads are rejected for the same business/payment account.
- [x] Exact duplicate receipt codes do not create duplicate transactions.
- [x] Potential duplicates without receipt codes can be reviewed by a human; confirmation is blocked until resolved.
- [x] Imported transactions retain their source import-row provenance.
- [x] Import confirmation is atomic and idempotent.
- [x] PostgreSQL and frontend import tests pass.

**Status:** PASSED (M-Pesa statement imports). Invoice imports are tracked separately in B5.

**Verified:** The Imports page uses real APIs. Uploads accept CSV/XLSX up to 10 MB, 50,000 rows and 100 columns; XLSX archives are checked against a 50 MB expanded-size limit and multiple worksheets are rejected rather than silently selecting one. Source rows, headers, file hash and private storage metadata are retained. Users can edit suggested mappings, validate rows, inspect accepted/rejected/duplicate counts, and explicitly confirm valid transactions. Exact receipt duplicates are blocked within a batch and across existing transactions in the same business. Rows without receipt codes are only flagged as possible duplicates when amount, normalized phone, direction and time within two minutes match; the reviewer sees the candidate transaction and chooses Import anyway or Skip. Confirmation is blocked while any candidate remains unresolved. The confirmation transaction writes financial records, import-row states, batch status and an audit event together. Full workspace verification: 148 tests passed, zero skipped (API 93, web 31, database 6, shared 16, reconciliation 2); typecheck, builds, Drizzle check and diff check passed.

**Remaining boundary:** Rows without receipt codes and without both phone and timestamp cannot be checked for possible duplicates and are not heuristically dropped. XLSX supports one worksheet per upload. Browser E2E coverage is deferred to B10.

---

## M5: Reconciliation Engine

**Goal:** Build deterministic payment-to-invoice matching.

### Tasks

- [ ] Define reconciliation domain types.
- [ ] Implement transaction normalization.
- [ ] Implement receipt-code matching.
- [ ] Implement account-reference matching.
- [ ] Implement candidate matching.
- [ ] Implement ambiguity detection.
- [ ] Implement match explanations.
- [ ] Implement confidence classification.
- [ ] Implement matching rules configuration.
- [ ] Implement reconciliation run creation.
- [ ] Implement proposal persistence.
- [ ] Implement repeat-run safety.
- [ ] Implement reconciliation summary.

### Acceptance Criteria

- [ ] Exact eligible receipt matches are identified.
- [ ] Exact eligible reference matches are identified.
- [ ] Ambiguous matches are not automatically accepted.
- [ ] Weak candidates require human review.
- [ ] Every proposal has an explanation.
- [ ] Reconciliation does not directly modify financial balances.
- [ ] Re-running reconciliation does not duplicate allocations.
- [ ] Matching unit tests pass.

**Status:** NOT STARTED

---

## M6: Exceptions and Financial Operations

**Goal:** Allow users to review proposed matches and perform safe financial operations.

### Tasks

- [ ] Accept match proposal.
- [ ] Reject match proposal.
- [ ] Manual allocation.
- [ ] Partial payment allocation.
- [ ] Multiple payment allocation.
- [ ] One payment across multiple invoices.
- [ ] Overpayment handling.
- [ ] Allocation reversal.
- [ ] Transaction reversal handling.
- [ ] Refund handling.
- [ ] Exception creation.
- [ ] Exception assignment.
- [ ] Exception resolution.
- [ ] Audit events.
- [ ] Concurrency-safe allocation operations.

### Acceptance Criteria

- [ ] Allocations cannot exceed available payment amounts.
- [ ] Allocations cannot exceed invoice balances.
- [ ] Partial payments work correctly.
- [ ] Overpayments retain their unallocated value.
- [ ] Allocation reversals preserve history.
- [ ] Transaction reversals are not treated as ordinary payments.
- [ ] Financial changes are auditable.
- [ ] Concurrent allocation tests pass.
- [ ] Financial integration tests pass.

**Status:** NOT STARTED

---

## M7: Dashboard, Reports and Exports

**Goal:** Provide useful operational visibility for accountants.

### Tasks

- [ ] Workspace dashboard.
- [ ] Business dashboard.
- [ ] Transaction listing.
- [ ] Transaction search.
- [ ] Invoice listing.
- [ ] Invoice payment history.
- [ ] Exception inbox.
- [ ] Reconciliation summary.
- [ ] Outstanding invoice report.
- [ ] Unallocated payment report.
- [ ] CSV exports.
- [ ] XLSX exports.
- [ ] Export access restrictions.
- [ ] Reporting tests.

### Acceptance Criteria

- [ ] Dashboard figures match server-calculated values.
- [ ] Reports respect business boundaries.
- [ ] Exports contain correct financial records.
- [ ] Reversal-adjusted balances are accurate.
- [ ] Exception summaries are accurate.
- [ ] Reporting tests pass.

**Status:** NOT STARTED

---

## M8: Hardening and MVP Readiness

**Goal:** Verify that the MVP is safe and usable for a controlled pilot.

### Tasks

- [ ] Full regression test suite.
- [ ] Business isolation review.
- [ ] Financial integrity review.
- [ ] Authentication security review.
- [ ] File upload security review.
- [ ] Error handling review.
- [ ] Database backup procedure.
- [ ] Database restore test.
- [ ] Logging review.
- [ ] Performance testing.
- [ ] Accessibility review.
- [ ] Responsive layout review.
- [ ] Production environment configuration.
- [ ] Deployment procedure.
- [ ] User workflow review.
- [ ] Documentation review.
- [ ] Pilot readiness checklist.

### Acceptance Criteria

- [ ] No unresolved release-blocking defects.
- [ ] All critical tests pass.
- [ ] Database backup and restoration work.
- [ ] Cross-business isolation is verified.
- [ ] Financial invariants are verified.
- [ ] Deployment can be reproduced.
- [ ] MVP workflows work end to end.

**Status:** NOT STARTED

---

# 6. Defect Tracking

Record defects using this format:

| Field | Description |
|---|---|
| ID | Unique issue identifier |
| Title | Short description |
| Severity | Critical, High, Medium, Low |
| Milestone | Related milestone |
| Description | What happened |
| Reproduction steps | How to reproduce |
| Expected result | Correct behaviour |
| Actual result | Observed behaviour |
| Status | Open, In Progress, Fixed, Verified |
| Resolution | What changed |

### Severity Definitions

- **Critical:** Financial corruption, cross-business data exposure, or severe security failure.
- **High:** Core workflow failure or incorrect financial result.
- **Medium:** Important feature malfunction with a workaround.
- **Low:** Cosmetic issue or minor usability defect.

Critical and high-severity issues block the affected milestone.

---

# 7. Change Tracking

Any material change to an approved requirement must be recorded.

| Field | Description |
|---|---|
| Change ID | Unique identifier |
| Date | Date proposed |
| Requirement | Affected requirement |
| Reason | Why the change is needed |
| Impact | Technical and product implications |
| Decision | Accepted or rejected |
| Related documents | Documents requiring updates |

Do not silently change product scope or financial behaviour during implementation.

---

# 8. Current Project Status

| Area | Status |
|---|---|
| Product specification | B0–B10 beta plan defined; controlled-beta boundaries recorded |
| Architecture | Implemented locally; security review outstanding |
| Database design | PostgreSQL schema and migrations implemented; checks pass |
| Test plan | 472 PostgreSQL-backed tests, 21 browser smoke checks, 18 API financial checks and 19 desktop + 19 mobile browser financial checks; see `docs/QA/MASTER_QA_PLAN.md` |
| QA tracker | Automated local QA passed; controlled-beta release gates remain blocked |
| Repository | `beta-build` local worktree; uncommitted changes preserved |
| Application implementation | B0–B9 complete; B10 controlled-beta hardening remains |
| Automated tests | 472 pass, zero skipped; PostgreSQL integration verified |
| Deployment | Not started; no external client data approved |

**Current milestone:** Automated local QA is green on 2026-12-06: 472 tests passed with no skips, browser smoke 21/21, API financial acceptance 18/18, desktop and mobile financial journeys 19/19 each, typecheck/build/schema/diff checks and production dependency audit passed. Three defects were fixed and covered by regression tests. Local backup/restore rehearsals are recorded. The app remains undeployed and is not approved for real client data.

**Remaining release gates:** independent security review; production HTTPS/session/CSRF verification; production host, secrets, persistent private storage, monitoring and incident contact; remote CI on a release branch; pilot privacy/data-handling approval and named operator sign-off. Feature gaps and third-party dependencies remain listed in `docs/QA/MASTER_QA_PLAN.md`; a green test suite does not make unbuilt features available. The older M0-M8 headings predate the current B0-B10 beta plan; `BETA_PROGRESS.md` remains the milestone source of truth.

---

# 9. Project Completion Rule

A milestone may be marked PASSED only when:

1. Its implementation is complete.
2. Its acceptance criteria are satisfied.
3. Relevant tests pass.
4. No unresolved critical or high-severity defect remains.
5. Changes have been inspected.
6. Documentation and this tracker are updated.

A milestone must not be marked PASSED merely because Copilot reports that implementation is complete.

## Beta continuation: B4 statement import

- [x] CSV/XLSX upload, parsing, file limits and private storage.
- [x] File hashing and duplicate-upload protection.
- [x] Source headers and raw rows preserved in PostgreSQL.
- [x] Suggested and manual column mapping.
- [x] Amount/date validation and row-level error reporting.
- [x] Exact receipt-code duplicate detection.
- [x] Explicit confirmation creates transactions with import-row provenance.
- [x] Atomic confirmation, unique constraints and audit event.
- [x] Import history, preview and cancellation.
- [x] Synthetic sample statement available from Imports page.
- [x] Human review of possible duplicates when receipt codes are absent.
- [ ] Invoice import workflow.
- [x] Full verification: 144 tests passed, zero skipped; typecheck/build/Drizzle/diff checks passed.


## B5: Customers, invoices and invoice imports

### Customer workflows
- [x] Business-scoped customer create/list/search/edit.
- [x] Archive/restore without deleting historical invoice links.
- [x] Archived customers are excluded from new invoice selection.

### Invoice workflows
- [x] Create/list/search/view/edit/void invoices.
- [x] Integer-minor-unit amounts and due-date validation.
- [x] Business-scoped normalized invoice-number and payment-reference uniqueness.
- [x] Customer name/phone/email bill-to snapshots.
- [x] Server-derived paid/outstanding balances from effective allocations after reversals.
- [x] Payment allocation and reversal history in invoice details.
- [x] Prevent changes to invoice identity/customer/amount/issue date once allocation history exists.
- [x] Invoice import-row/batch/source-file/source-row provenance.

### Invoice import workflows
- [x] CSV/XLSX upload with private storage, generated filenames and file hashing.
- [x] Suggested/manual column mapping for invoice, customer, amount, dates and payment reference fields.
- [x] Row-level validation for amounts, dates, customer contacts and required fields.
- [x] Duplicate invoice-number and payment-reference detection within the business and current file.
- [x] Preview, confirm, cancel, import history and raw source-row preservation.
- [x] Transaction-safe confirmation, late-duplicate handling and audit events.
- [x] Imported customer contact details preserved as invoice snapshots; no automatic customer-master merge.

### Verification
- [x] PostgreSQL integration tests cover business isolation, uniqueness, archived customers, allocation/reversal-derived balances, import idempotency, late duplicate conflicts, all-duplicate imports and source provenance.
- [x] Frontend tests cover API-backed invoice listing, invoice creation and exact minor-unit conversion, plus allocated-invoice edit restrictions.
- [x] Full workspace verification: 181 tests passed, zero skipped (API 115, web 42, database 6, shared 16, reconciliation 2); typecheck/build/Drizzle/diff checks passed.

**Status:** PASSED. Browser E2E is deferred to B10.


## Beta continuation: B6 reconciliation (2026-11-28)

- [x] Deterministic exact receipt-code and account-reference matching.
- [x] Suggestion-only combined evidence, ambiguity detection and reasoned unmatched/insufficient-data outcomes.
- [x] Reversal/allocation-aware eligible balances and business-scoped input loading.
- [x] Persist immutable run, proposal and result snapshots.
- [x] Idempotent run creation, including concurrent retries and conflicting-key protection.
- [x] Authenticated business-scoped create/list/detail endpoints and role checks.
- [x] PostgreSQL integration tests for isolation, persistence and idempotency.
- [x] Verification: 203 tests passed, zero skipped; typecheck, builds, Drizzle check and diff check passed.

**B6 status:** PASSED. Reconciliation frontend remains B8; financial allocation writes remain B7.


## Beta continuation: B7 financial operations (2026-11-28)

- [x] Idempotency keys and request fingerprints for allocations and allocation reversals.
- [x] Unique proposal-to-allocation relationship reserved for proposal acceptance.
- [x] Active exception deduplication indexes.
- [x] Manual allocation with integer-minor-unit bounds and PostgreSQL row locks.
- [x] Partial payments, one payment split across invoices and multiple payments against one invoice.
- [x] Same-key retries return the original allocation/reversal; conflicting key reuse is rejected.
- [x] Allocation reversal is append-only, partial and audited; over-reversal is rejected.
- [x] Explicit imported reversal/refund linking with aggregate reversal cap and REVERSAL_REVIEW case; prior allocations are not automatically changed.
- [x] Unmatched, ambiguous, insufficient-data and unpaid-invoice exceptions created from reconciliation results and deduplicated across reruns.
- [x] Exception inbox list/filter, assignment, resolution and dismissal APIs with role checks and audit events.
- [x] Partial-payment exceptions opened/refreshed as allocations are recorded.
- [x] Full workspace verification: API 131, web 42, database 8, shared 16, reconciliation 15; 212 passed, zero skipped. Typecheck, builds, Drizzle check and diff check passed.
- [x] Accept reconciliation proposals transactionally with run/business/status validation, current-balance rechecks, proposal uniqueness, idempotent retries and audit events.
- [x] Reject pending proposals with a required reason, scoped status transitions and audit events; rejected proposals cannot later be accepted.
- [x] Preserve explicit partial proposal acceptance and keep excess payment value unallocated.
- [x] Create/deduplicate OVERPAYMENT cases from reconciliation outcomes; refresh them as allocations change, reopen them after allocation reversals restore excess, and resolve them when no unallocated amount remains.
- [x] Reconcile overpayment case amounts against linked imported reversals.
- [x] Add PostgreSQL coverage for stale proposal balances, same-key concurrent acceptance/allocation/reversal, full reversal replay, wrong reversal type/direction, cross-business links, viewer write denial and outsider inbox denial.
- [x] Review lock ordering, post-lock idempotency rechecks, unique proposal allocation, append-only reversals and effective-balance calculations.
- [x] Confirmed allocations transition UNPAID_INVOICE to PARTIAL_PAYMENT or resolved; allocation reversals recalculate invoice cases and reopen unpaid/partial states when required.
- [x] Full workspace verification after final B7 changes: API 137, web 42, database 8, shared 16, reconciliation 15; **218 passed, zero skipped**. Workspace typechecks, builds, Drizzle check and `git diff --check` passed.

**B7 status:** PASSED. Frontend integration remains B8.


## B8: Frontend accountant workflow (2026-11-28)

- [x] Dashboard uses server-calculated totals and selected-business context.
- [x] Business directory, payment accounts, business editing/archive and business-member roles use workspace/business APIs.
- [x] M-Pesa statement upload, mapping, validation, possible-duplicate review, confirmation, history and cancellation use import APIs.
- [x] Transaction register uses the ledger API with search, filters and pagination.
- [x] Manual allocation dialog from incoming payments validates positive amounts against both unallocated payment and invoice outstanding balances; writes use idempotency keys.
- [x] Invoice detail shows allocation/reversal history and supports partial allocation reversal with a required audit reason; viewers cannot reverse.
- [x] Imported REVERSAL/REFUND debits can be linked to an original incoming payment from the transaction register; linked rows are marked and already-reversed payments are excluded from suggestions.
- [x] Financial writes invalidate transaction, invoice, dashboard, exception and reconciliation read models.
- [x] Customer and invoice list/create/edit/void/import workflows use the APIs; invoice balances remain server-derived.
- [x] Reconciliation run history/details and explicit proposal accept/reject actions use the API.
- [x] Exception inbox filters, assignment, resolution and dismissal use the API.
- [x] Report summary displays server-calculated values; export controls remain disabled until B9.
- [x] Authenticated entry, workspace setup, route navigation and primary page API states have frontend regression coverage.
- [x] Fixed the initial-session/login race by cancelling the in-flight `/auth/me` query before writing authenticated cache state.
- [x] Removed static demo workspace metadata from the live shell; demo-only settings remain clearly labelled.
- [x] Frontend tests cover manual allocation bounds, idempotency headers, allocation reversal reasons and viewer restrictions. Full local PostgreSQL verification is recorded in the latest B10 run below.

**B8 status:** PASSED. Browser E2E of the complete accountant journey remains a B10 release gate.

## B9: Reports and pilot usability

- [x] CSV and XLSX exports for reconciliation summary, outstanding invoices, unallocated payments and audit activity.
- [x] Export formula-injection protection and business-scope verification.
- [x] Export totals reconciled against server/database totals in PostgreSQL integration coverage.
- [x] Synthetic sample workspace with multiple businesses and edge-case records.
- [x] Responsive/accessibility smoke across primary pages and concise accountant guidance.


## B9: Report exports (2026-11-28)

- [x] Reconciliation summary export uses server-calculated payment, allocation, invoice and exception totals.
- [x] Outstanding invoice export uses effective allocations after allocation reversals and excludes void/settled invoices.
- [x] Unallocated payment export includes current unallocated balances, matching outcome, import provenance and masked payer phone.
- [x] Audit activity export includes timestamp, action, entity, actor and request ID without exposing raw before/after JSON payloads.
- [x] CSV output quotes fields and neutralizes formula-like values; XLSX output writes user data as text cells.
- [x] Inclusive date filters, calendar-date validation, 367-day range ceiling and 50,000-row export ceiling.
- [x] Business membership is checked server-side; export responses are private/no-store.
- [x] API route, serializer, PostgreSQL integration and frontend download tests pass.
- [x] Synthetic M-Pesa and invoice sample CSV files are downloadable from their respective import screens; sample phone fields are blank.
- [x] Pre-populated synthetic multi-business sample workspace and demo records.
- [x] Responsive/accessibility pass and concise accountant guidance.
- [x] Production bundle split into cacheable vendor/page chunks; no Vite size warning remains.

**B9 status:** PASSED.


## B10: Security, reliability and controlled beta release (2026-11-28)

- [x] Document current auth/session/CSRF, tenant-scope, upload-storage, export and logging controls.
- [x] Document deployment preflight, one-instance rate-limit constraint, secret/TLS requirements, migration rollback and incident response.
- [x] Rehearse PostgreSQL custom-format backup and restore into a fresh database; restored counts verified.
- [x] Archive and restore the private upload directory; all three source files compared byte-for-byte after extraction.
- [x] Run Chrome smoke against the production Vite build at 390px and 1365px: 19 checks passed, zero failed, including manual-allocation, imported-reversal-linking and allocation-reversal dialogs plus an exact-reference proposal allocation.
- [x] Check primary pages for horizontal overflow, accessible button/input names and skip-to-main link; fix mobile Sign out accessible name.
- [x] Fix workspace creation timestamp normalization and add a PostgreSQL integration assertion.
- [x] Production-build browser test logs in, navigates the accountant screens, opens manual allocation and imported-reversal linking dialogs, accepts one exact-reference proposal into a real allocation, and opens the invoice allocation-reversal form.
- [x] Local synthetic API acceptance journey: 18 checks covering imports, reconciliation, two partial payments, split allocation, over-allocation rejection, overpayment retention/resolution, imported reversal linking, append-only allocation reversal, final balances and tenant isolation.
- [x] Full browser-level financial journey on desktop and mobile: submits partial/split allocations, caps overpayment, links imported reversal, reverses allocation with an audit reason and resolves exceptions; final database balances and history are asserted (19/19 checks on each viewport).
- [ ] Independent security review and session expiry/revocation/browser CSRF verification on production-like HTTPS.
- [ ] Production host, TLS, secrets, persistent private storage, monitoring and incident contact configured.
- [ ] Remote CI passes on the release branch.
- [ ] Pilot privacy/data-handling approval and named operator sign-off.

**Latest full local verification (2026-12-06):** 472 tests passed, zero failed, zero skipped (API 300, web 99, database 8, shared 16, reconciliation 49). Browser smoke 21/21; API financial acceptance 18/18; desktop financial browser acceptance 19/19; mobile financial browser acceptance 19/19. Typecheck, production build, Drizzle schema check, `git diff --check` and `pnpm audit --prod` passed. Detailed evidence: `docs/QA/MASTER_QA_PLAN.md`.

**B10 local QA status:** PASSED for the documented synthetic local scope. **Controlled-beta release status:** BLOCKED pending independent security review, production HTTPS/secrets/storage/monitoring, remote CI on the release branch, and pilot privacy/operator sign-off. No external client data or public production release is approved.


## Final hardening verification (2026-11-28)

- [x] Full local unit/API/PostgreSQL suite on unified Vitest 5.1.2: **236 passed, zero skipped** (API 144, web 53, database 8, shared 16, reconciliation 15).
- [x] All workspace typechecks, production builds, Drizzle check, automation-script syntax checks and `git diff --check` passed.
- [x] `pnpm audit --prod` and full `pnpm audit` report no known vulnerabilities.
- [x] Global Fetch Metadata and same-origin guard on state-changing API methods with a cross-origin rejection regression test.
- [x] Local synthetic financial acceptance journey: **18/18**.
- [x] Final production-preview Chrome smoke: **19/19** checks passed, 0 failed.
- [ ] Remaining release gates are external/production gates: independent security review, production HTTPS/session/CSRF verification, production secrets and persistent private storage, monitoring/incident contact, remote CI on a release branch, and pilot privacy/operator sign-off.
