# Ujumu Private Beta Build Plan

**Purpose:** Deliver a usable, controlled beta for Kenyan accountants and bookkeepers.
**Starting point:** Existing M0 frontend, API, shared, database and reconciliation foundations.
**Release target:** One accountant can manage multiple client businesses, import M-Pesa transactions and invoices, reconcile payments, resolve exceptions and export reports.
**Principle:** Correct financial outcomes and tenant isolation take priority over feature breadth and visual polish.

## 1. Product decisions for this beta

### Included
- Email/password accounts and secure server-managed sessions.
- One accountant workspace with multiple client businesses and payment accounts.
- Business-level roles and server-enforced access.
- CSV and XLSX imports for M-Pesa statements and invoices.
- Preview, column mapping, row-level validation, duplicate detection and import history.
- Transaction and invoice records with source provenance.
- Deterministic, explainable reconciliation.
- Exact receipt/reference matching, cautious candidate suggestions and ambiguity review.
- Manual matching and allocations, partial payments, split payments, overpayments and allocation reversals.
- Exceptions, audit history, operational dashboard and CSV/XLSX reports.
- Synthetic demo dataset and a controlled pilot deployment.

### Explicitly excluded
- Live Daraja/API callbacks, STK Push and payment initiation.
- PDF parsing, OCR, bank reconciliation and eTIMS.
- AI/ML matching, accounting-software integrations and customer portal.
- Mobile apps, subscriptions/billing, multi-currency, microservices, Redis and Kubernetes.
- Complex enterprise permissions and advanced analytics.

### Financial and security rules that cannot be compromised
- Store money as integer minor units; never use floating-point arithmetic.
- Preserve original uploaded files and raw source rows; never silently discard rejected rows.
- Distinguish exact duplicates from possible duplicates. Never deduplicate solely on amount/time.
- Never auto-accept ambiguous or weak matches.
- Keep payments, invoices and allocations separate.
- Never allocate more than a payment's available value or an invoice's outstanding balance.
- Preserve allocation reversals and payment reversals as distinct, traceable events.
- Enforce workspace/business access on every server request and query.
- Use PostgreSQL transactions and concurrency-safe locking for financial writes.
- Use synthetic data until privacy, security and pilot controls are ready.

## 2. Milestones and execution order

## B0 - Baseline audit and plan alignment
**Goal:** Establish the real implementation state before adding features.
- Inspect all existing API modules/routes, frontend features, schema, migrations, tests and environment configuration.
- Run the current build, typecheck, test suite and database checks; record the actual baseline.
- Compare the code with PRODUCT_SPEC, ARCHITECTURE, DATABASE_DESIGN and TEST_PLAN.
- Identify missing route registration, incomplete placeholders, schema gaps, dead demo-only paths and security risks.
- Correct stale QA tracker statuses and document any necessary design decisions.
**Acceptance:** A verified gap list exists; no existing work is overwritten; baseline checks and known failures are recorded.

## B1 - Development and test foundation
**Goal:** Make local development repeatable and safe.
- Verify PostgreSQL setup, migration workflow, clean-database bootstrap and test database isolation.
- Confirm API configuration, error shape, request IDs, structured logging and health/readiness.
- Add/verify CI for install, typecheck, build, unit tests and PostgreSQL integration tests.
- Establish synthetic fixtures and a deterministic test-data reset/seed workflow.
**Acceptance:** A clean database can be migrated and seeded; CI runs the same essential checks; no secrets or real client data are committed.

## B2 - Identity, sessions and workspace
**Goal:** Users can securely create an account and enter their workspace.
- Registration, login, logout, password hashing and session validation/revocation.
- Secure cookie settings, CSRF strategy, auth rate limits and generic credential errors.
- Workspace creation and membership roles.
- Protected frontend routes and session-aware API client.
**Acceptance:** Unauthenticated access is denied; expired/revoked sessions fail; password/session tests pass; a new user can create and access a workspace.

## B3 - Client businesses and payment accounts
**Goal:** An accountant can manage separate client entities.
- Business create/list/view/update/archive flows.
- Business membership and role checks.
- Paybill, Till, Pochi and other payment-account setup.
- Business selector and business-scoped navigation.
- Server-side authorization helpers used consistently by all business routes.
**Acceptance:** One workspace can manage at least two businesses; records and accounts remain isolated; cross-business ID manipulation is rejected in API tests.

## B4 - Import infrastructure and M-Pesa statements
**Goal:** Import payment records safely from CSV/XLSX.
- Secure multipart upload, size/type limits, generated storage names and private storage.
- Import batches, file hashes, raw row preservation and processing states.
- CSV/XLSX parsing, header detection, manual column mapping and preview.
- Row-level validation for dates, amounts, receipt codes, phone, account reference and transaction type.
- Duplicate classification: identical file, exact row/transaction duplicate, possible duplicate and legitimate similar transaction.
- Confirm/cancel import, persist accepted records and expose import history/errors.
**Acceptance:** Valid files import; invalid rows are explained; source data remains traceable; repeated/overlapping imports do not create false duplicates or lose legitimate transactions.

## B5 - Customers, invoices and invoice imports
**Goal:** Expected payments are represented accurately.
- Customer and invoice create/list/view/edit/archive workflows.
- CSV/XLSX invoice import using the same preview/mapping/validation pattern.
- Invoice number/reference uniqueness scoped to a business.
- Server-derived paid and outstanding balances from effective allocations.
- Invoice status transitions, due dates and payment history.
**Acceptance:** Invoices can be created manually and imported; invalid rows are reported; balances are derived consistently and cannot be manually desynchronized.

## B6 - Reconciliation engine and run history
**Goal:** Generate safe, explainable payment-to-invoice results.
- Implement pure TypeScript matching rules with deterministic outputs.
- Exact receipt-code matching and exact account-reference matching.
- Candidate suggestions using amount, phone, payer/name and time only as supporting evidence.
- Explicit ambiguity, no-match and insufficient-data outcomes with reasons.
- Exclude ineligible, reversed, already exhausted and previously allocated values.
- Persist reconciliation runs and proposals; make reruns idempotent.
**Acceptance:** Exact unique matches are identified; ambiguous/weak matches remain for review; every result explains its evidence; running twice creates no duplicate financial effects.

## B7 - Financial operations, review and audit
**Goal:** Let accountants make and correct decisions without corrupting balances.
- Exception inbox for unmatched, ambiguous, partial, overpayment and potential duplicate cases.
- Accept/reject proposal and manual allocation workflows.
- Partial payments, multiple payments per invoice and one payment split across invoices.
- Preserve overpayment as unallocated value.
- Allocation reversal distinct from underlying M-Pesa transaction reversal/refund.
- PostgreSQL transaction boundaries, row locks or equivalent concurrency control.
- Append-only audit events for imports, reconciliation decisions, allocations, reversals and permission changes.
**Acceptance:** Allocation limits hold under concurrent requests; reversals restore balances without deleting history; all financial decisions are attributable and auditable.

## B8 - Frontend integration and accountant workflow
**Goal:** Replace synthetic screens with real API-backed workflows.
- Connect dashboard, businesses, payment accounts, imports, transactions, invoices, reconciliation, exceptions and reports to API.
- Remove or clearly isolate development-only demo fixtures.
- Add search, filters, pagination, loading/empty/error/success states and clear validation feedback.
- Show source provenance, match reasons, allocation history and business context.
- Ensure server-calculated totals are displayed without client-side financial authority.
**Acceptance:** The full core workflow works in the browser without relying on fake financial records; all screens respect the selected business and permissions.

## B9 - Reports, exports and pilot usability
**Goal:** Produce useful, trustworthy accountant outputs.
- Reconciliation summary by business and period.
- Matched, unmatched, ambiguous and unallocated payment reports.
- Outstanding invoices, partial payments, overpayments and reversal-aware balances.
- CSV and XLSX export with correct business scoping and formula-injection protection.
- Synthetic sample workspace with multiple businesses and realistic edge cases.
- Basic responsive/accessibility pass and concise user guidance.
**Acceptance:** Export totals reconcile to server/database totals; synthetic demo covers the major scenarios; an accountant can understand and complete the workflow without developer intervention.

## B10 - Security, reliability and controlled beta release
**Goal:** Release a limited beta only after critical risks are verified.
- Full regression, API, database and browser E2E suites.
- Cross-workspace/business isolation and permission review.
- Authentication, session, CSRF, rate-limit and upload-security review.
- Migration, backup and restore rehearsal.
- Production environment secrets, HTTPS, secure cookies, logging and error monitoring.
- Kenyan Data Protection Act/ODPC applicability and retention review before real client data.
- Deployment runbook, rollback plan and pilot feedback channel.
**Acceptance:** No unresolved critical/high defects; all core E2E flows pass; backup restore works; isolation and financial invariants are verified; deployment and rollback are reproducible.


## 3. Mandatory end-to-end acceptance journey

A beta is not complete until this entire journey works with synthetic data:
1. Register an accountant and create a workspace.
2. Create two separate client businesses and configure payment accounts.
3. Import a Paybill CSV/XLSX statement into business A.
4. Import invoices for business A, including exact references and partial-payment cases.
5. Preview, map, validate and confirm both imports.
6. Run reconciliation and inspect explanations.
7. Confirm eligible exact matches; manually review ambiguous and unmatched items.
8. Allocate a partial payment, complete it with a second payment, and split one payment across invoices.
9. Preserve an overpayment as unallocated; reverse an allocation and verify balances/history.
10. Verify business B cannot see business A's records.
11. Export a reconciliation report and verify totals against the application.
12. Repeat an import and reconciliation run without creating duplicate financial effects.

## 4. Definition of done for every milestone

A milestone is complete only when:
- Its scope and acceptance criteria are met.
- Relevant unit, API and PostgreSQL integration tests pass.
- Typecheck and relevant builds pass.
- Security, tenant isolation and financial implications are reviewed.
- Existing regression tests still pass.
- Documentation and QA tracker reflect the actual state.
- The diff is inspected; no unrelated changes or secrets are included.
- The result is reported honestly, including any unverified items.

## 5. Working method

- Work directly in the existing repository on a dedicated beta development branch; preserve `main` as the known-good foundation.
- Do not overwrite uncommitted work or the separate backend-foundation worktree.
- Implement one milestone at a time, but batch related tasks within that milestone to avoid needless interruptions.
- Prefer small, reviewable commits at meaningful checkpoints. Do not push or deploy without explicit approval.
- Use independent review for architecture/security-sensitive changes, but never let multiple agents edit the same files.
- Do not add dependencies or infrastructure unless a concrete requirement justifies them.
- If implementation reveals a conflict in the design documents, record the decision before changing behaviour.

## 6. Beta release boundary

The first beta is for a small number of invited accountants using synthetic data first, then carefully approved pilot data after privacy/security review. It is not a public self-service SaaS launch and must not be described as production-ready merely because it is deployed.

**Release gate:** All mandatory end-to-end acceptance steps, financial invariants, access isolation, backup/restore and deployment checks must pass.
