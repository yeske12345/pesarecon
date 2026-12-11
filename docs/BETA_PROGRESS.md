# Ujumu Beta Progress

## Current working-tree snapshot (2026-12-06)

This section supersedes older dated progress statements below where they describe an earlier branch or test count.

- Working branch: beta-build. Committed baseline: 77f6bb8 (feat: complete Ujumu accountant workflows and hardening). The current working tree contains preserved, uncommitted UI/design work plus the current reliability changes. Nothing has been committed, pushed, merged or deployed in this finalisation pass.
- Authentication, public Bearer API and public document-request rate limits are now PostgreSQL-backed and shared across API instances. Counters use atomic upserts, cap growth at the configured limit plus one, and expired buckets are pruned in bounded batches. Login/registration also uses PostgreSQL-shared buckets; the in-memory hook is retained only for isolated no-database tests.
- Recurring invoice templates now support monthly, quarterly and annual calendar-safe, idempotent DRAFT generation with explicit manual issue. Exception evidence has a separate private upload/retrieval/void workflow. Bank statements support exact one-to-one invoice/expense evidence links with manual confirmation, concurrency protection, audit and period locks.
- Webhook events are now inserted in the source transaction for reconciliation completion (including aggregate unmatched exceptions), exception assignment, and document-request creation. Rollback integration tests verify the source transaction and outbox event fail together. This is a targeted set of atomic event paths, not a claim that every business mutation is universally wired to the outbox.
- Recurring invoice templates are now implemented with monthly, quarterly and annual calendar-safe cadence, manual idempotent DRAFT generation, snapshot amounts/customer details, audit events and explicit manual issuance. DRAFT invoices are excluded from reconciliation, receivables, ledger/report totals, cash-flow inflows, reminders and PDF issue output; allocation/proposal acceptance rejects them. Migration 0033 is applied to the local development database.
- Webhook delivery recovery now enforces the final-attempt cap: an expired final lease becomes terminal FAILED instead of being reclaimed forever. The overdue-document worker records an audit event after 20 failed attempts, including a process crash on the final lease.
- Existing Band 1–5 accountant workflows remain implemented in development. Current working-tree verification on 2026-12-06: 501 automated tests passed across 128 test files with zero failures/skips (API 328, web 108, database 8, shared 41, reconciliation 16); typecheck, production build, Drizzle check, lint and diff checks passed. Browser smoke passed 21/21, API financial acceptance 18/18 and desktop/mobile browser acceptance each passed 19/19. Exact commands and logs are recorded in docs/QA/MASTER_QA_PLAN.md.
- Still not implemented as complete product capabilities: branch entities/branch permissions/reporting; full general-purpose bank reconciliation beyond the one-to-one invoice/expense evidence MVP; logged-in client inbox; accounting-provider financial data sync; live Daraja C2B; OCR/advanced anomaly detection.
- Still partial or awaiting real-world acceptance: recurring reconciliation worker operations; durable production volume/object storage, retention policy and backups for the new private local-file adapter; WhatsApp/email production delivery; authentic anonymised KRA/eTIMS formats and accountant UAT; provider-certified imports; production private storage/retention operations and full worker deployment.
- External release gates remain: Safaricom approval and credentials/client consent, real KRA exports, real accountant UAT, provider credentials/approved templates/consent, production infrastructure and secret provisioning, offsite backup/monitoring, independent security assessment, remote CI on the release candidate, and pilot sign-off.

Do not use older milestone numbers or historical test counts below as current release verification.


- **Updated:** 2026-11-28
- **Working branch:** `beta-build`
- **Published baseline:** `main` at `70e650a`

| Milestone | Status | Evidence / remaining boundary |
|---|---|---|
| B0 Baseline audit | COMPLETE | `docs/BETA_AUDIT.md`; baseline and gaps recorded. |
| B1 Development and test foundation | COMPLETE | PostgreSQL 16 Compose service, CI workflow, synthetic CSV fixtures; clean-database migration and 79-test verification passed. |
| B2 Identity, sessions and workspace | COMPLETE | Auth and workspace API, origin checks, per-IP auth rate limits, protected frontend and workspace setup; full suite was verified at 91 passed, 0 skipped before B3. |
| B3 Client businesses and payment accounts | COMPLETE | Real workspace-backed business directory and selector; atomic business + initial payment-account setup; additional Paybill/Till/Pochi/Other accounts; edit/archive controls; business-member assignment and role changes; server-side access checks; cross-workspace/business PostgreSQL tests. Browser-level end-to-end coverage is deferred to B10. |
| B4 M-Pesa statement imports | COMPLETE | CSV/XLSX upload, private storage, file hashing, source-row preservation, column mapping, validation, exact duplicate detection, human review of possible duplicates, import history and transaction-safe confirmation are implemented. Invoice imports are B5. |
| B5 Customers and invoices | COMPLETE | Customer directory and archive/restore; invoice CRUD/detail/void; CSV/XLSX invoice imports; duplicate protection; allocation-derived balances and payment history. Full verification passed. |
| B6 Reconciliation | COMPLETE | Pure deterministic matching, explainable outcomes, PostgreSQL run snapshots, idempotent API and business-scoped run history. Full tests and workspace verification passed. |
| B7 Financial operations and review | COMPLETE | Proposal accept/reject, manual and split allocations, partial/unpaid invoice exception transitions, append-only allocation reversals, imported-reversal linking, overpayment lifecycle, exception inbox APIs, audit and concurrency/idempotency protections are implemented and verified. |
| B8 Frontend accountant workflow | COMPLETE | Dashboard, businesses/payment accounts, imports, transactions, customers/invoices, reconciliation/proposal review, exception inbox, manual allocation, imported-reversal linking and allocation reversal are API-backed. |
| B9 Reports and pilot usability | COMPLETE | Four business-scoped CSV/XLSX exports, synthetic multi-business sample workspace, responsive/accessibility smoke and accountant guidance are implemented and verified. |
| B10 Security and controlled beta release | IN PROGRESS | Local financial API acceptance, global CSRF guard, dependency audit and backup/restore rehearsal pass. Full browser form-submission journey, independent security review, production environment, remote CI and pilot approval remain. |

## Current verified state

- Branch `beta-build` is based on the published foundation. `main` and the separate `backend-foundation` worktree remain untouched.
- Local PostgreSQL Compose service is running. Its named volume is persistent. Stop it with `pnpm db:down`; that command does not delete the volume.
- Latest full workspace verification: **236 tests passed, zero skipped** (API 144, web 53, database 8, shared 16, reconciliation 15). Workspace typecheck, production builds, Drizzle check and git diff check passed against local PostgreSQL.
- Dashboard, business/payment-account management, statement and invoice imports, transaction register with manual allocation, customers/invoices with reversal history, reconciliation proposal review, exception inbox and live financial summary are API-backed and business-scoped. The app shell now shows the selected live client business and role instead of static demo workspace metadata.
- Reports provide server-calculated summaries and CSV/XLSX exports. Settings preferences remain explicitly demo-only and are outside the core accountant workflow.
- Vite vendor chunking now keeps the app entry at 39.03 kB (8.06 kB gzip) and the largest React vendor chunk at 436.82 kB (131.61 kB gzip); no chunk-size warning remains.
- GitHub Actions is configured but has not run remotely because the beta branch has not been pushed.
- B3 is complete against its API and UI acceptance criteria. The production-build responsive/navigation smoke and API-level synthetic financial acceptance journey pass; full browser form-submission coverage remains B10. Workspace invitation/add-member flow is not implemented; business membership management applies to users already in the workspace.
- No commit, push, merge or deployment has been performed in this beta work session.

## B3 completion update (2026-11-28)

- Replaced the client-business directory and selected-business context with workspace-scoped API data. Synthetic fallback remains only for the clearly labelled demo dashboard when workspace lookup is unavailable.
- Added atomic business-plus-initial-payment-account creation. PostgreSQL regression coverage proves a failed account insert rolls back the business record.
- Added payment-account listing and additional Paybill/Till/Pochi/Other account creation.
- Added business edit/archive controls and business-member list/role assignment UI.
- Added eligible workspace-member discovery scoped to business administrators and workspace owners. The generic workspace member directory remains owner-only.
- Server-side business/workspace authorization and PostgreSQL tests cover multiple businesses, account isolation, cross-workspace denial, viewer restrictions, role assignment and archive behavior.
- Final verification: 107 tests passed, zero skipped (API 64, web 19, database 6, shared 16, reconciliation 2); all workspace typechecks, builds, Drizzle checks and `git diff --check` passed.
- Browser E2E coverage is deferred to B10. Workspace invitations/add-member flow is not implemented; business membership assignment applies to users already in the workspace.
- Ruling: defer browser E2E for the business setup journey to B10, when the complete accountant journey can be tested. Cost if wrong: a browser-only integration defect could survive until B10; API and component tests cover the underlying contracts.

## B4 statement-import completion (2026-11-28)

- Added authenticated CSV/XLSX statement upload for a selected business and active M-Pesa payment account.
- Uploads are limited to 10 MB, 50,000 source rows and 100 columns. XLSX files are limited to a single non-empty worksheet and a 50 MB declared expanded archive size. Formula cells are preserved as formula text, not evaluated.
- Uploaded files are written outside the web public directory with generated UUID filenames, private directory/file permissions, and SHA-256 hashes. Failed database writes remove the just-written file. The original filename is stored only as metadata; storage paths are never returned to the client.
- Import batches preserve source headers, worksheet name and raw row values. A partial unique index prevents re-uploading the same file for the same business/payment account.
- Added deterministic column suggestions and editable mapping for receipt code, date/time, amount or Paid In/Withdrawn, direction, payer, phone, account reference and details.
- Added exact integer-minor-unit amount parsing, EAT-aware day-first date parsing, row-level validation and database field-length guards. Exact receipt-code duplicates are flagged within the file and against previously imported transactions in the same business. Rows without receipt codes are not auto-deduplicated.
- Added explicit import confirmation. Valid rows are inserted into transactions in a single PostgreSQL transaction, linked to their import rows, protected by unique receipt/source fingerprints, and recorded in an audit event. Concurrent duplicate receipt conflicts are retained as duplicate rows instead of silently creating a second transaction.
- Added import history, 20-row previews, cancellation before confirmation, and a synthetic sample CSV in the web app. Invoice imports and potential-duplicate review for rows without receipt codes remain.
- Latest full verification: 148 tests passed, zero skipped (API 93, web 31, database 6, shared 16, reconciliation 2); typecheck, builds, Drizzle check and diff check passed.
- Ruling: amount+phone+direction+time similarity is a review candidate, never a definite duplicate. A user must explicitly import or skip the row. If phone or timestamp is missing, the system does not infer a duplicate. Cost if wrong: some overlapping statement rows without receipt codes and without usable phone/time may be imported twice; this is safer than silently dropping a legitimate payment.

- B4 acceptance: complete. Invoice import is explicitly B5 and is not counted as a B4 blocker.

## B4 completion update (2026-11-28)

- Completed the statement-import sub-scope. Rows without receipt codes are compared against same-business transactions and earlier rows in the same file using exact amount, normalized phone, direction and a two-minute time window. Similarities are only possible duplicates, never automatic drops.
- Reviewers can explicitly choose Import anyway or Skip. The API prevents confirmation while unresolved possible duplicates remain and records the decision in the audit log.
- PostgreSQL integration coverage exercises candidate lookup, unresolved-confirmation blocking, Import and Skip decisions, and the resulting persisted transaction/row states. Frontend tests cover the human review flow.
- Full verification on local PostgreSQL: 148 tests passed, zero skipped (API 93, web 31, database 6, shared 16, reconciliation 2); all workspace typechecks, builds, Drizzle check and `git diff --check` passed.
- The M-Pesa statement-import milestone is complete. Invoice import is explicitly B5, not a remaining B4 blocker.


## B5 customer and invoice completion (2026-11-28)

- Customer directory supports business-scoped list/search, create/edit and archive/restore. Archived customers remain visible on historical invoices but cannot be selected for new invoices.
- Invoice API and frontend support create/list/search/detail/edit/void, invoice-number and payment-reference uniqueness within a business, integer-minor-unit amounts, due-date validation and audit events.
- Invoice number uniqueness is normalized with lower(trim(invoice_number)); payment references are protected by a business-scoped unique index.
- Invoice paid/outstanding balances and OPEN/PARTIALLY_PAID/PAID/VOID status are server-derived from effective allocations after allocation reversals. Invoice detail includes allocation and reversal history. Editing invoice identity, customer details, issue date or amount is blocked after allocation history exists; due date and descriptive metadata remain editable.
- Invoice CSV/XLSX imports have private generated-name storage, file hashing, import history, suggested/manual column mapping, row-level amount/date/contact validation, duplicate invoice-number and payment-reference detection, preview, confirm/cancel and transaction-safe persistence. Repeated file uploads are blocked per business. Concurrent invoice-number/payment-reference conflicts are retained as duplicate rows rather than silently discarded.
- Imported invoices retain import-row, batch, filename and source-row provenance. Customer name, phone and email are stored as invoice bill-to snapshots. Import does not automatically merge/create customer master records because names and contact details can be ambiguous; the accountant can link a verified customer record later. Imported invoices start OPEN and are not automatically allocated to payments.
- Added PostgreSQL coverage for customer archive behaviour, invoice uniqueness, business isolation, effective payment/reversal balances, invoice import idempotency, late duplicate conflicts, source provenance and all-duplicate imports. Frontend tests cover invoice creation, exact minor-unit conversion, allocated-invoice edit restrictions and API-backed invoice page behaviour.
- Full workspace verification: 181 tests passed, zero skipped (API 115, web 42, database 6, shared 16, reconciliation 2); workspace typechecks, builds, Drizzle check and `git diff --check` passed.
- Ruling: imported customer details remain invoice snapshots rather than auto-created customer master records. Cost if wrong: accountants must explicitly link or create customer records when they need a reusable customer directory entry; this avoids silently merging two different people who share a name.
- B5 acceptance: complete. Browser E2E for the complete accountant journey remains deferred to B10.


## B6 reconciliation completion (2026-11-28)

- Implemented deterministic evidence-based reconciliation in the pure TypeScript package. Exact receipt-code/account-reference matches are distinguished from suggestion-only combined evidence; duplicate/conflicting identifiers remain ambiguous. Weak or missing evidence produces explicit outcomes and explanations.
- Added PostgreSQL input loading with business scope, eligible incoming-payment filtering, currency checks, existing allocation/reversal-aware balances, void/paid invoice exclusion and optional inclusive date windows.
- Added immutable reconciliation run, proposal and result snapshots, rules version, business-scoped idempotency key and unique proposal constraints. Same key/same period returns the original run; conflicting reuse is rejected, including concurrent submissions.
- Added authenticated API create/list/detail routes. Accountants/admins/owners can run; viewers can read; cross-business access is denied. Reconciliation does not create allocations or change financial balances.
- Fixed timestamp parameter handling and JSON recordset field mapping after PostgreSQL integration tests exposed both defects.
- Verification on local PostgreSQL: API 124 passed, web 42 passed, database 6 passed, shared 16 passed, reconciliation 15 passed: 203 total, zero skipped. Workspace typecheck, all builds, Drizzle check and `git diff --check` passed.
- Frontend reconciliation UI remains B8. GitHub Actions has not run remotely because `beta-build` remains unpushed. No commit, push, merge or deployment was performed.

**B6 status: COMPLETE. B7 status: COMPLETE. B8 status: IN PROGRESS.**


## B7 financial operations progress (2026-11-28)

- Added migration 0012 for idempotent allocations/reversals and proposal-to-allocation uniqueness. Added migration 0013 for active exception deduplication. Both migrations applied successfully to local PostgreSQL; Drizzle check passes.
- Implemented business-scoped manual allocation API with integer minor units, transaction/invoice row locks, effective-balance checks, request fingerprints, idempotency, role checks and transactional audit events. Partial allocations, one payment split across invoices and multiple payments against one invoice are supported. Over-allocation is rejected; excess funds remain unallocated.
- Implemented append-only partial/full allocation reversal records with amount bounds, row locks, idempotency and audit. Reversals restore effective transaction availability and invoice outstanding balance without deleting allocation history.
- Implemented explicit linking of imported REVERSAL/REFUND debit transactions to original PAYMENT credits. Linked reversal totals cannot exceed the original payment. If the original has effective allocations, a REVERSAL_REVIEW exception is opened; existing allocations are never automatically reversed.
- Reconciliation runs now open/refresh unmatched-payment, ambiguous-match, insufficient-data and unpaid-invoice cases. Active exception partial unique indexes prevent repeated runs from multiplying active cases.
- Implemented exception inbox list/filter, assignment, IN_REVIEW, resolution and dismissal APIs with business access checks and audit events. Manual partial allocations open/update PARTIAL_PAYMENT cases; reversal links open REVERSAL_REVIEW cases.
- Focused PostgreSQL tests cover partial/split/multiple-payment allocation, amount bounds, idempotency, concurrent allocation, partial reversal, over-reversal rejection, imported reversal linking and exception creation/review.
- Full workspace verification on local PostgreSQL: API 131 passed, web 42 passed, database 8 passed, shared 16 passed, reconciliation 15 passed: **212 passed, zero skipped**. Workspace typecheck, all builds, Drizzle check and `git diff --check` passed.
- Added proposal acceptance/rejection endpoints. Acceptance validates business/run/proposal scope and pending status, locks the proposal, rechecks idempotency after lock acquisition, locks transaction then invoice, revalidates current effective balances, records one allocation linked to the proposal, updates proposal status and writes an audit event in the same transaction. Explicit partial acceptance is supported; it cannot exceed the proposal amount or current balances.
- Rejected proposals require a reason, are scoped to the supplied business and run, and cannot subsequently be accepted. Repeated rejection is idempotent and does not multiply audit events.
- Confirmed allocations now transition invoice cases correctly: UNPAID_INVOICE closes when a payment is applied, PARTIAL_PAYMENT opens or refreshes while a balance remains, and both close when fully paid. Allocation reversals recalculate the state, restoring UNPAID_INVOICE after a full reversal or PARTIAL_PAYMENT after a partial reversal.
- Reconciliation outcomes with `OVERPAYMENT_REVIEW` now create deduplicated OVERPAYMENT cases. Accepting an overpayment proposal allocates no more than the invoice balance and leaves excess unallocated. Manual allocations refresh/resolve the case; allocation reversals can reopen it; linked imported reversals are subtracted from the remaining-excess calculation.
- Hardened same-key concurrent retries by rechecking allocation/proposal/reversal idempotency after row locks. Allocation reversals now serialize against new allocations by locking the affected transaction and invoice after locking the allocation. Transaction-reversal links lock both transaction rows in deterministic ID order.
- Added PostgreSQL coverage for proposal acceptance/rejection, stale proposal balances, concurrent same-key acceptance/allocation/full reversal replay, partial-payment cases, overpayment open/reopen/resolve lifecycle, cross-business reversal-link denial, wrong reversal/original direction, viewer write denial and outsider exception-inbox denial.
- Focused verification: API TypeScript checks passed; financial-operations and reconciliation PostgreSQL integration/route tests passed (8 focused tests across the latest run; separate concurrency rerun also passed); `git diff --check` passed.
- Final full workspace verification on local PostgreSQL: API 133, web 42, database 8, shared 16, reconciliation 15; **214 passed, zero skipped**. Workspace typechecks, builds, Drizzle check and `git diff --check` all passed.
- B8 frontend integration remains separate; no browser E2E was claimed as part of B7.
- No commit, push, merge or deployment was performed. `beta-build` remains local.

**B7 status: COMPLETE. B8 status: COMPLETE. B9 is next.**


## B8 frontend accountant workflow completion (2026-11-28)

- Connected the dashboard and transaction register to server-backed, selected-business data; added business-scoped search/filter/pagination and explicit loading, empty and error states across the accountant pages.
- Connected business and payment-account management, M-Pesa statement import/review, customer and invoice workflows, reconciliation run/proposal review, exception assignment/resolution and report summary screens to the existing API.
- Added API-backed frontend regression coverage for the primary screens and the authenticated entry flow.
- Fixed an authentication race where a late initial `/auth/me` 401 could overwrite a successful login in the React Query cache. Login and registration now cancel the in-flight session query before caching the authenticated user.
- Removed static demo workspace name, role, period and “Demonstration Mode” labels from the live application shell. The shell now reflects the selected client business and marks the application as a private beta.
- Confirmed report summary values are server-calculated. CSV/XLSX export controls remain disabled and clearly marked as B9 work. Settings preferences remain explicitly demo-only.
- Full local PostgreSQL verification: **224 tests passed, zero skipped** (API 137, web 48, database 8, shared 16, reconciliation 15). `pnpm -r typecheck`, `pnpm -r build`, `pnpm -r test`, `pnpm db:check` and `git diff --check` passed.
- Browser E2E of the complete end-to-end accountant journey remains deferred to B10. The Vite main shared chunk remains above the advisory 500 kB threshold (692.44 kB / 212.03 kB gzip).

**B8 status: COMPLETE. B9 status: IN PROGRESS.**


## B9 report-export slice (2026-11-28)

- Added authenticated `GET /api/v1/businesses/:businessId/reports/:reportType/export` for `SUMMARY`, `OUTSTANDING_INVOICES`, `UNALLOCATED_PAYMENTS` and `AUDIT_ACTIVITY`.
- Added server-side PostgreSQL read models. Summary totals use integer minor units and effective allocations after allocation reversals; invoice balances are current and reversal-aware; unallocated payments include masked payer phone and source provenance; audit exports expose event metadata without before/after JSON payloads.
- Added CSV and XLSX rendering. CSV cells are quoted and formula-like values are prefixed safely; XLSX user values are written as text cells. Both formats use private/no-store response headers.
- Added inclusive optional date filters, a maximum 367-day range, a 50,000-row cap and business-membership checks.
- Wired the report selector, date inputs, CSV/XLSX download actions, pending/error/success states and catalogue selection into the reports page.
- Verification: **231 tests passed, zero skipped** (API 143, web 49, database 8, shared 16, reconciliation 15); workspace typecheck, build, Drizzle check and `git diff --check` passed.
- Added synthetic M-Pesa and invoice sample CSVs to the relevant import screens; the files contain no personal phone details. A pre-populated multi-business sample workspace is still pending.
- Remaining: sample workspace/demo dataset, responsive/accessibility pass and accountant guidance.

**B9 status: IN PROGRESS.**


## B9 completion and B10 release hardening (2026-11-28)

- Completed the report-export UI and API for summary, outstanding invoices, unallocated payments and audit activity in CSV/XLSX. PostgreSQL integration tests verify server-derived balances, effective allocations, reversals, masked payer data, date filtering and tenant scope.
- Added `scripts/seed-demo.mjs` and `pnpm demo:seed`: a repeatable, local-only synthetic accountant account with two businesses, separate Paybill/Till accounts, six invoices, four imported M-Pesa transactions, one exact duplicate receipt, two partial allocations and a reconciliation run. The generated credentials live in ignored `.demo-credentials.json` with mode 0600.
- Added the accountant quickstart and security/backup/controlled-beta runbook.
- Added a Chrome DevTools Protocol browser smoke command. Against the production Vite preview build, all 10 main pages passed at 390px, reports passed at 1365px, manual allocation, imported-reversal-linking and allocation-reversal dialogs opened, one exact-reference proposal was accepted into a real allocation, no horizontal overflow was detected, and the mobile accessibility smoke passed: 19 checks, zero failures.
- Fixed the mobile Sign out button's missing accessible name found by the smoke test.
- Split frontend vendor chunks. The app entry is 39.03 kB (8.06 kB gzip); the largest vendor chunk is 436.82 kB (131.61 kB gzip). Vite no longer reports the 500 kB chunk warning.
- Fixed a PostgreSQL workspace-creation timestamp serialization defect. Focused integration and route tests passed (7/7).
- Rehearsed a custom-format PostgreSQL dump/restore into a fresh database and separately archived/restored the private uploads directory. Restored database counts matched; all three uploaded source files passed byte-for-byte comparison. Temporary rehearsal artifacts were removed.
- Stabilized test execution on modest developer machines: root workspace tests now run sequentially; web jsdom tests use one worker.
- Remaining B10 gates: full browser financial acceptance journey including split allocation/overpayment and imported-reversal resolution, independent security review, production-like HTTPS/session/CSRF verification, production host/secrets/monitoring, remote CI on release branch and pilot privacy/operator sign-off.
- No commit, push, merge or deployment was performed.

**B9 status: COMPLETE. B10 status: IN PROGRESS.**


## B8 financial-operation UI completion (2026-11-28)

- Added a manual allocation dialog to eligible incoming payment rows in the transaction register. It shows available payment value and invoice outstanding balance, defaults to the smaller balance, validates positive integer minor units and rejects over-allocation before sending.
- Added append-only allocation reversal controls to invoice payment history. Accountants/admins can reverse a partial or full effective allocation with a reason; the dialog shows prior reversal records and retains the original allocation. Viewers can inspect history but cannot reverse.
- Both write flows send idempotency keys and invalidate transaction, invoice, dashboard, exception and reconciliation queries after success.
- Added frontend tests for available-balance validation, integer minor-unit payloads, idempotency headers, reversal reason and viewer restrictions.

**B8 status: COMPLETE.**


## Final local verification checkpoint (2026-11-28)

- Full PostgreSQL-backed workspace suite: **236 passed, 0 skipped** (API 144, web 53, database 8, shared 16, reconciliation 15).
- Workspace typecheck and test typecheck passed; all workspace production builds passed; Drizzle schema check passed; both local automation scripts pass `node --check`; `git diff --check` passed.
- Production Vite build has no chunk-size warning. Entry chunk: 39.03 kB (8.06 kB gzip); largest React vendor chunk: 436.82 kB (131.61 kB gzip).
- Production-build Chrome smoke at 390px and 1365px: **19 passed, 0 failed**. It visits all 10 primary pages, opens the manual-allocation dialog, imported-reversal linking dialog and invoice reversal form, accepts an exact-reference proposal into a real allocation, checks horizontal overflow, accessible names, the skip link and selected-business context.
- Seed rerun verified that existing imports, partial allocations and reconciliation history are not duplicated. The sample workspace contains two businesses, six invoices, four imported transactions, two partial manual allocations and a fresh reconciliation run in the Acacia sample business. The production-build smoke accepts one exact-reference proposal into a real allocation and leaves another proposal available for review.
- B8 manual allocation and allocation-reversal frontend controls are now complete and covered by frontend tests.
- B10 remains open for manual browser interaction of the full partial/split/overpayment/reversal journey, independent security review, production-like HTTPS/session/CSRF checks, production hosting/monitoring, remote CI on the release branch and pilot privacy/operator sign-off.


## B8 imported reversal-linking UI completion (2026-11-28)

- Added a **Link payment** action for imported REVERSAL/REFUND debit rows in the transaction register. The dialog lists original incoming payment records, suggests a reference match for accountant confirmation and explains that existing allocations are not automatically reversed.
- Ledger read models now expose `reversalOfTransactionId`; linked reversal rows display **Linked** rather than offering a second link action. Already-reversed original payments are excluded from link suggestions.
- Added frontend coverage for the suggested original payment and idempotent read-model refresh. The production-build Chrome smoke now checks the imported-reversal link dialog as well as allocation/reversal dialogs.

**B8 status: COMPLETE.**


## Final controlled-beta hardening pass (2026-11-28)

- Added `pnpm e2e:financial`, a local-only, isolated synthetic-business acceptance journey. It passed **18 checks** across invoice and M-Pesa imports, row mapping/confirmation, exact-reference reconciliation, two partial payments settling one invoice, one payment split across two invoices, over-allocation rejection, capped overpayment with retained unallocated excess, exception resolution, imported reversal linking, separate append-only allocation reversal, final invoice balances, audit export and business isolation.
- Enforced Fetch Metadata and exact same-origin checks for all state-changing API methods, not only login/logout. Added an API-level regression test proving cross-origin writes are rejected while same-origin and non-browser clients without Origin remain supported.
- Upgraded all workspaces to one Vitest version (`5.1.2`), Zod (`4.6.7`) and the Zod-compatible React Hook Form resolver (`5.9.2`). Updated form input/output typing for coerced settings values without weakening validation.
- Patched the legacy esbuild dependency used by Drizzle Kit and overrode ExcelJS's vulnerable UUID dependency. Both `pnpm audit --prod` and the full `pnpm audit` report **no known vulnerabilities**.
- Updated the web test worker configuration for Vitest 5. `pnpm -r --workspace-concurrency=1 typecheck`, all production builds, `pnpm db:check`, script syntax checks and `git diff --check` passed. The production bundle still has no Vite chunk-size warning.
- Final PostgreSQL-backed suite: **236 tests passed, 0 skipped** (API 144, web 53, database 8, shared 16, reconciliation 15).
- Final Chrome production-preview smoke: **19 checks passed, 0 failed** at 390px and 1365px, including primary page navigation, allocation/reversal dialogs, imported-reversal linking, exact-reference proposal allocation, horizontal overflow and mobile accessibility checks.
- The API financial acceptance journey is automated end-to-end. The browser smoke verifies the financial dialogs and one proposal-allocation action, but does not yet automate all form submissions for partial/split allocation and reversal; this remains a browser-level B10 gate.
- B10 still requires an independent security review, production-like HTTPS and session verification, a real deployment environment with TLS/secrets/storage/monitoring, remote CI on the release branch and pilot data/privacy/operator approval. No external client data or public launch is approved.


## Multi-practice accounts and team access (2026-11-29)

- One personal Ujumu login can now belong to multiple accounting-practice workspaces. The profile menu groups those practices and switches the active workspace without signing out. The active workspace selection persists per browser; client-business queries are scoped to that workspace.
- Added **Add account** flows to create a separate practice or join an existing one through an invitation. Invitation tokens are random, stored only as SHA-256 hashes, bound to the invited email, expire after seven days, and can be revoked or accepted once. Invitees can sign in or register and are returned to the invitation after authentication.
- Added workspace roles: **Owner**, **Admin** and **Member**. Owners retain ownership and can appoint admins. Admins can manage client operations and invite regular members but cannot remove the owner or appoint another admin. Client Admin, Accountant and Viewer permissions are assigned per client business, not globally. A practice Admin can access all clients; a Client Admin only administers the clients assigned to them.
- Added Team & Access settings: member directory, client-level access summary, invitations, revoke, role changes and member removal. Membership and invitation changes are recorded in the audit log. Removing a member also removes their client-business memberships in that practice.
- Workspace data remains isolated. Existing Acacia records stay in their current workspace; switching practices changes the client directory and does not move or duplicate financial data.
- Invitation email delivery is not configured. Owners/admins create an invitation and share the one-time link themselves; the interface states this explicitly.
- Added database migrations for workspace invitations, Admin role support and unique pending invitations. PostgreSQL integration tests cover invitation email binding, single-use tokens, assigned client roles, Admin access, role restrictions and team-directory assignments. Frontend tests cover account switching and authentication return paths.


## 2026-11-30 fresh verification and reconciliation safeguard

- Fresh full workspace verification with the local `.env` and PostgreSQL configured: **262 tests passed, zero skipped** (API 148, web 62, database 8, reconciliation 28, shared 16). Workspace typechecks, production builds and Drizzle migration check passed. The build emitted only third-party Zod/Rollup annotation warnings.
- The financial acceptance run exposed a matcher false positive: a generated receipt suffix shared with an invoice reference could create high reference similarity despite unrelated payer identity. The probabilistic matcher now requires a corroborating name signal alongside fuzzy-reference similarity; phone and previously approved payer evidence remain independent identity signals.
- Added a regression test for unrelated references sharing a generated suffix. Reconciliation package verification after the change: **29 tests passed** and package build passed.
- Updated the synthetic financial acceptance fixture so its unrelated payment is not confused with the partial-payment invoice, and its debit reversal uses a separate reference so the test can exercise the intended manual-link-after-allocation workflow.
- Local synthetic financial API acceptance after the fix: **18/18 checks passed**, including imports, exact-reference partial payments, split allocation, overpayment handling, reversal linking, allocation reversal, audit history and business isolation.
- The full workspace suite was run immediately before the matcher safeguard; after the safeguard, the affected reconciliation package and full 18-check API acceptance journey passed. A second full workspace run has not yet been performed.
- B10 remains IN PROGRESS: full browser form-submission journey, independent security review, production-like HTTPS/session checks, production host/secrets/monitoring, remote CI and pilot privacy/operator approval remain. No commit, push, merge or deployment was performed.

## 2026-12-02 full verification and authentication-flow fix

- Fixed the authenticated workspace-directory loading race. The shared business context now waits for the authentication check to complete before querying workspaces and client businesses, preventing an initial anonymous 401 from leaving the app stuck on “Businesses unavailable” after login.
- Added a regression test proving the directory remains disabled until authentication is ready, then loads workspaces and businesses successfully.
- Corrected migration `0014_cooing_steel_serpent.sql`, replacing a literal `\\n` between SQL statements with a real statement-breakpoint newline. A fresh, isolated PostgreSQL verification database applied the complete migration history successfully; the normal development database was not used for schema setup.
- Fresh full workspace test run against the isolated PostgreSQL database: **193 tests passed, zero failed and zero skipped across 45 test files**.
- All workspace typechecks and production builds passed. Drizzle migration check and `git diff --check` passed.
- Production-build browser smoke: **21 checks passed, zero failed**, covering all 10 main pages at mobile width, desktop reports context, authentication, workspace/client selection, payment-account selection, manual allocation and imported-reversal dialogs, invoice allocation reversal, and accessibility basics.
- Synthetic financial API acceptance: **18/18 checks passed**, including invoice and statement imports, partial and split allocations, over-allocation rejection, overpayment retention, reversal linking, allocation reversal, audit history and business isolation.
- Full dependency audit and production dependency audit both report **no known vulnerabilities**.
- Updated browser-smoke page-title expectations for the current Imports and Settings headings.
- B10 remains IN PROGRESS. Full browser submission of the complete partial/split/overpayment/reversal journey, independent security review, production-like HTTPS/session/CSRF verification, production host/secrets/private storage/monitoring and pilot privacy/operator sign-off remain release gates. No production deployment or approval for external client data is implied by this local verification.
