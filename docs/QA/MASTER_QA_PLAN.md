# Ujumu: Full 35-Feature QA Plan

**Scope:** all 35 features in `FEATURE_SPACE_ARCHITECTURE.md`
**Branch:** `beta-build`
**Environment:** local development only, synthetic data only
**Release posture:** QA in progress; this document does not declare the beta production-ready.

## Finalisation regression and implementation update (2026-12-06)

The current uncommitted working tree was fully checked locally: **498 automated tests passed across 127 test files with zero failures/skips** (API 325, web 108, database 8, shared 41, reconciliation 16). Workspace typecheck, production build, Drizzle schema/migration check, repository lint command and git diff check all passed. Browser smoke passed 21/21, API financial acceptance 18/18, desktop financial browser acceptance 19/19, and mobile financial browser acceptance 19/19. All test data was synthetic.

Newly verified reliability work:
- Authentication login/registration, public Bearer API and public document-request portal use PostgreSQL-shared fixed-window limits with atomic upserts, capped counter growth and bounded expiry cleanup. The in-memory auth hook is only used by isolated tests that construct the app without a database.
- Reconciliation completion (and aggregate unmatched-exception event), exception assignment and document-request creation write webhook outbox rows inside the source transaction. Rollback integration tests verify atomicity for those paths, not every mutation.
- Webhook workers fail stale deliveries terminally after the configured final attempt; retries below the cap recover.
- The overdue-document worker audits retry exhaustion after 20 failures and recovers an expired lease from a crash on the final attempt.
- Recurring invoice templates support monthly, quarterly and annual cadence; manual idempotent draft generation; explicit human issuance; due/end-date rules; template/date uniqueness; snapshot amounts/customer details; and audit events. Drafts are excluded from reconciliation, allocations, receivables, cash-flow, reminders and issued-PDF downloads.
- Exception evidence is a distinct tenant-scoped upload/retrieval/void-with-audit workflow. Both client document requests and exception evidence share a private local-file adapter with separate namespaces, 0700 directories, 0600 files, traversal/symlink rejection and collision-safe writes. This is not an object-store adapter.
- Bank reconciliation now supports one-to-one exact full-amount bank-credit-to-invoice and bank-debit-to-expense evidence links. Strong/weak suggestions remain human-reviewed; uniqueness and concurrency controls, unlink audit history, tenant/role scope, direction/period database guards and month-end locks are tested. It does not split/part-match bank items, post to a ledger or handle bank fees automatically.

This remains development-only. Webhook and overdue workers are separate processes and have not been deployed/supervised in production. Real KRA exports, accountant UAT, Safaricom production approval/credentials, live provider configuration, offsite backups, monitoring and independent security review remain external gates.

## 1. QA objective and rules

Verify every roadmap feature against its actual acceptance contract, across API, database, browser, permissions, financial correctness and failure handling. A feature is **PASS** only when its implementation exists, its required tests pass, and its user-facing workflow is verified. A planned or provider-dependent capability is **NOT BUILT**, **PARTIAL** or **BLOCKED**, never PASS.

Do not change financial behaviour to make a test green. Do not weaken tenant/role checks, idempotency, audit history, period locks or human review. Use integer KES minor units for all financial assertions. Use the database as the source of truth; never accept client-calculated balances. All external-provider tests must use mocks or approved sandbox accounts. Never trigger live Safaricom, WhatsApp, email or accounting-provider activity during local QA.

Preserve the existing worktree and local services. Do not reset, stash, clean, commit, push, merge, deploy or run migrations against production. Never print or copy secrets into QA output. Keep synthetic data visibly named and isolated.

## 2. Current known implementation boundaries

These are known from the current Band 2–5 delivery documents and must remain visible in the outcome:

- Recurring invoices (#15) now have template CRUD, month-end-safe monthly/quarterly/annual cadence, idempotent manual DRAFT generation, explicit issue action, audit, and draft exclusions from payment/receivables/reporting workflows. They are not automatically issued or sent.
- Notification delivery (#9) has event dispatch and a WhatsApp transport foundation, but the local environment is dry-run by default, has no approved templates/credentials configured and has no email sender.
- The collection portal (#31) is an upload-only expiring-link surface, not a full logged-in client inbox. Exception evidence (#11) is a separate authenticated, tenant-scoped upload/retrieval workflow. Treat that narrower scope honestly.
- Accounting connections (#33) include CSV export profiles and OAuth connection/health-check foundations. They do **not** synchronise invoices, expenses, customers or payments.
- Daraja C2B (#34) is not delivered; production onboarding, client authorisation and provider credentials are prerequisites.
- OCR and advanced anomaly detection (#35) are not delivered as a product capability.
- Bank statement imports now support a limited one-to-one exact evidence-matching workflow for invoices and expenses. They do not support split/partial bank matches, a general ledger or automatic postings. Bank/eTIMS source formats and any claims of statutory correctness must be validated with anonymised, real-world sample exports before claiming broad format support. Ujumu does not file taxes or transmit eTIMS records.
- Email/WhatsApp/API/webhook workers, durable production storage, full transactionally coupled source-event coverage, observability, offsite backup/restore and independent security review have production caveats documented in Band 4/5. Authentication, public API and upload rate limits are PostgreSQL-shared; selected webhook-producing source operations write the outbox in the source transaction. The private-file adapter currently uses local filesystem storage.

Any feature not confirmed by code and an end-to-end test is marked **VERIFY** until proven. QA cannot convert a missing feature into a pass.

## 3. The 35-feature acceptance matrix

| # | Feature | Required QA evidence | Known implementation disposition |
|---:|---|---|---|
| 1 | Custom-branded PDF reports | Save branding; render all report types; verify name/colour/footer; verify private logo policy, workspace isolation and PDF correctness | Band 1 delivered; verify end-to-end |
| 2 | Client activity monitoring | Create auditable actions; filter by client, actor, category and date; paginate/export; prove inaccessible clients are excluded and sensitive payloads omitted | Band 1 delivered; verify |
| 3 | Practice-wide reporting and analytics | Compare server-side portfolio totals with the sum of authorised client totals; test filters, partial access, empty state and CSV scope | Band 1 delivered; verify |
| 4 | Customer aliases and reference normalisation | Case/spacing/Unicode normalisation, uniqueness, add/edit/remove, audit, cross-business isolation; ambiguous alias remains a suggestion, never an exact auto-match | Band 1 delivered; verify |
| 5 | Client-specific reconciliation settings | Default behaviour, setting validation, tenant isolation, run-time snapshot immutability and human-review safeguards | Band 1 delivered; verify |
| 6 | Bulk reconciliation and exception resolution | Explicit selected IDs, bounded batches, per-record permissions/results, idempotent retry, transaction rollback and audit; uncertain matches cannot be auto-accepted | Band 1 delivered; verify |
| 7 | Recurring reconciliation schedules | Timezone/cadence boundaries, next-run calculation, unique run identity, lease/claim concurrency, pause/archive and visible failures; ensure UI does not promise a worker that is not running | Band 1 delivered; verify worker boundary |
| 8 | Multi-branch and multi-till management | Create/edit/deactivate branches and till/paybill accounts; staff-to-branch scope; prevent cross-branch reads/writes; branch and consolidated totals reconcile | PARTIAL / branch entity and branch-scoped access absent; multiple payment accounts exist but are not branches |
| 9 | Email/WhatsApp discrepancy notifications | Trigger each supported event; consent and opt-out; dry-run; template/credential absence; signed status callback; retry/dedupe and delivery-history accuracy | Partial/configuration-dependent; no real sender configured |
| 10 | Public API and webhooks | Bearer-only auth; scopes, allow-list, expiry/revocation; HMAC; SSRF/DNS policy; retries, replay/deduplication, rate limits and tenant isolation | API-first development implementation; production caveats remain |
| 11 | Mobile document and exception evidence upload | Mobile viewport upload; request/token scope, expiry/revocation, MIME/signature/size limits, private retrieval and no cross-client access; verify exception evidence separately from generic document upload | Implemented locally: expiring upload-only client requests plus a distinct exception-evidence workflow with tenant/role scope, signature/size validation, private retrieval and void-with-audit retention. Accountant UAT and production storage operations remain |
| 12 | Branded PDF invoices | Correct invoice/customer/business/payment data; no invented line items or tax; business isolation; content type, safe filename and no-store headers | Band 2 delivered; verify |
| 13 | Customer account statements | Opening + dated invoice debits + allocation credits + reversal debits = closing balance; date boundaries, customer/business isolation, CSV/PDF formula-injection safety | Band 2 delivered; verify |
| 14 | WhatsApp-ready payment reminders | Message equals current outstanding amount; paid/void ineligible; safe phone normalisation; no automatic send; stale invoice and XSS/input cases | Band 2 delivered; share/copy only |
| 15 | Recurring invoices | Template validation, calendar cadence, idempotent draft generation, no automatic issue, correct customer/business scope and audit | IMPLEMENTED LOCALLY: API/UI/schema and PostgreSQL integration, route and calendar tests pass; pilot UAT and production release checks remain |
| 16 | Payment ageing and credit control | Business-timezone ageing buckets, no-due-date bucket, reversal-aware amounts; payment promise state transitions, concurrency and audit; promises never mutate balances | Band 2 delivered; verify |
| 17 | Expense register and receipt attachments | Create/edit/void/paid; exact amounts/categories; private receipt signature/type/size checks; authenticated scoped download/delete; audit and period-lock interaction | Band 3 delivered; verify |
| 18 | Recurring expense templates | Weekly/monthly/quarterly/annual occurrence calculation; end-of-month/leap-year boundaries; idempotent manual draft generation; no hidden worker | Band 3 delivered; explicit manual generation |
| 19 | Budgets and spending categories | Category isolation; monthly budget CRUD; actual spend includes only defined statuses; variance calculations and boundary dates | Band 3 delivered; verify |
| 20 | Cash-flow calendar | Reconcile expected collections to outstanding invoice balances after allocations/reversals; include/exclude bill states correctly; timezone/date handling; clearly not a bank balance | Band 3 delivered; estimate only |
| 21 | eTIMS sales report import | Supported format fixtures; preview/mapping/errors; duplicates; provenance; tenant isolation; safe confirmation and rollback | Development import/parser/UI exists; confirm anonymised KRA source-file compatibility and ingestion persistence under PostgreSQL |
| 22 | Sales reconciliation | Compare eTIMS sales, invoices and payment events without treating them as equivalent; unmatched/duplicate/date/amount cases; review-only differences and audit | Development reconciliation and review logic exists; verify persisted source records, one-to-one matching, audit and anonymised KRA scenarios |
| 23 | eTIMS purchase report import | Supported format fixtures; supplier/amount/date validation; row errors, duplicate file/import safety, provenance and tenant isolation | Development import/parser/UI exists; confirm anonymised KRA source-file compatibility and ingestion persistence under PostgreSQL |
| 24 | Purchase reconciliation | Compare purchase evidence, supplier payments and expenses; split/partial/date mismatch; no silent posting; trace each discrepancy to evidence | Development reconciliation and review logic exists; verify persisted source records, one-to-one matching, audit and anonymised KRA scenarios |
| 25 | Tax-record discrepancy review | Missing/duplicate/amount/date flags; false-positive explanations; human disposition and audit; never label a difference as a tax finding | Verify actual scope; no tax advice or filing |
| 26 | Secure client document-request links | Expiry/revocation, allowed file types, file/count limits, upload token scope, upload-count concurrency, private storage and authenticated staff retrieval | Band 4 delivered; verify |
| 27 | Monthly close tasks and statutory reminders | Required vs optional blockers; due-date clamping; assignments; notes/status audit; invalid membership rejection; task snapshot immutability | Band 5 delivered; verify |
| 28 | Practice-wide close/workload matrix | Server-side aggregation, all filters, authorised client set, counts/progress/next due and consistent period boundaries | Band 5 delivered; verify |
| 29 | Month review, approval and period locking | Separation of duties; all transition permissions; reasoned request-changes/reopen; database-level guards across every dated financial table; concurrent writes vs lock | Band 5 delivered; verify API + direct DB paths |
| 30 | Reusable close templates | Starter/custom template CRUD; immutable generated snapshots; idempotent generation; month-end due-day clamp; business/workspace isolation | Band 5 delivered; verify |
| 31 | Client collection portal | Mobile upload-only page; token expiry/revocation, request scope, file restrictions, count limits and isolation; explicitly distinguish from a logged-in client inbox | Upload-only portal delivered; logged-in inbox not built |
| 32 | Bank statement reconciliation | Import/validate bank rows; exact and suggested evidence; duplicate protection; link/unlink/review; reconcile bank totals and allocation effects; tenant isolation | Partial MVP now implemented: period-level bank credits/debits; exact one-to-one invoice-credit and expense-debit evidence links; human-confirmed suggestions; duplicate/concurrency protection; unlink history; audit and closed-period guards. Not a general ledger: split/partial bank matching, bank fees and automatic postings remain unsupported |
| 33 | Accounting exports/integrations | CSV profile preview and totals; OAuth state one-use/expiry; encrypted token vault; tenant binding; refresh/disconnect; provider health checks; confirm no financial sync is claimed | Partial: export profiles + OAuth health checks; financial sync not built |
| 34 | Safaricom Daraja C2B integration | When implemented: signed/verified callback, duplicate event idempotency, account/till binding, amount/receipt validation, retry safety, reconciliation provenance, sandbox certification then approved production test | **NOT BUILT / provider onboarding prerequisite** |
| 35 | OCR and advanced anomaly detection | When implemented: fixture corpus, extraction accuracy/confidence, unsupported files, adversarial PDFs/images, explainable anomaly reasons, human approval and zero silent posting | **NOT BUILT / exploratory roadmap item** |

## 4. Test environment and synthetic fixture model

Use a fresh synthetic namespace for each end-to-end run. Minimum fixture set:

- Workspace A: practice owner, accountant/preparer, independent reviewer, business admin and read-only viewer.
- Workspace B: unrelated owner and business to prove tenant isolation.
- Workspace A clients: VAT SME, non-VAT SME, payroll-only client, and a branch/till test business where supported.
- Financial records: invoices with no payment, full payment, two partial payments, one payment split across invoices, overpayment, reversal, refund/void case, overdue/no-due-date invoice, expenses in every relevant lifecycle state, bank/eTIMS rows and a duplicate import fixture.
- Request/evidence records: valid PDF/JPEG/PNG/WebP, wrong extension/magic bytes, oversize file, expired/revoked token and cross-business token attempt.
- Provider fixtures: mocked HTTP success, invalid signature, timeout, 429/5xx, duplicate callback, token expiry and refresh failure. Never use real credentials in automated tests.

Money assertions must be expressed in integer minor units and compared against independently computed expected values. Avoid relying only on values returned by the same API under test.

## 5. Cross-feature journeys

Run these as API integration tests and at least one browser journey where a real user action is involved:

1. **Client onboarding to first reconciliation:** create workspace/client/payment account; import invoices and M-Pesa statement; map/preview; confirm once; replay confirm; run reconciliation; inspect explanation and proposal; accept exact match; leave ambiguous match for human review.
2. **Receivable lifecycle:** generate branded invoice PDF; issue a reminder link; record two partial payments; inspect customer statement and ageing; record a payment promise; break/keep/cancel it; verify balances only change through allocations/reversals.
3. **Overpayment and reversal:** accept only invoice balance; preserve excess; link imported reversal; reverse allocation with reason; resolve exception; verify historic payment trail and every report total.
4. **Expenses and cash flow:** attach a private receipt; move PLANNED to RECORDED/PAID/VOID; generate recurring draft twice; prove idempotency; inspect budget actuals and cash-flow estimates.
5. **eTIMS review:** import sales and purchase files; inspect rejects/duplicates; compare invoices/expenses/payment evidence; review each discrepancy; prove no source financial data is silently posted or altered.
6. **Client document collection:** create a request; open on mobile; upload valid and invalid files; expire/revoke link; verify staff-only retrieval and no access to another client.
7. **Practice close:** generate each starter template; assign tasks; change template after generation; prove old snapshot is unchanged; submit, request changes, resubmit, independent approve, lock; attempt writes through APIs and direct DB for every protected table; reopen with reason.
8. **Practice insights and reporting:** compare each business report with portfolio aggregation; change member permissions; prove summaries, activity and exports exclude inaccessible clients.
9. **Integration resilience:** exercise API keys, webhook signatures/retries, notification dry-run, provider OAuth mock flows and workers; prove no external send or provider write occurs by default.
10. **Role and tenant matrix:** repeat representative reads/writes across owner/admin/accountant/business admin/reviewer/viewer, Workspace B and expired/revoked client/API tokens.

## 6. Execution sequence

### Phase 0 — Establish truth
- Capture branch, uncommitted-change count and running service state.
- Read feature plans and existing tests; map every roadmap item to implementation, API, UI and test files.
- Mark each feature IMPLEMENTED, PARTIAL, NOT BUILT or VERIFY before assigning test results.
- Do not alter or discard existing changes.

### Phase 1 — Financial correctness
- Run domain tests for money conversion, matching, allocations, reversals, invoices, statements, ageing, expenses, budgets, cash flow and close readiness.
- Exercise concurrency/idempotency/duplicate imports and transaction rollback against local PostgreSQL.
- Cross-check statements, dashboards, PDF/CSV reports and close totals against independent synthetic expectations.

### Phase 2 — Identity, privacy and permissions
- Exercise authentication, session expiry/revocation, tenant isolation, workspace/business/branch membership, reviewer separation, API scopes and upload-token boundaries.
- Inspect direct repository/SQL paths and PostgreSQL triggers for critical protections; API-only tests are insufficient for database invariants.
- Run adversarial file, URL, signature, formula-injection and rate-limit tests.

### Phase 3 — Feature API and UI verification
- Exercise every available feature's create/read/update/archive/review/export path and empty/loading/error states.
- Add component tests for important user actions, not just rendering.
- Use browser-driven journeys for imports, reconciliation, receivables, expenses, document upload, reports, notifications and month-end close.

### Phase 4 — Reliability and operations
- Test retries, duplicate delivery, worker lease expiry, concurrent claims, timezone/month/year boundaries, leap years, DST-independent Kenya dates and large-but-valid uploads.
- Verify backup and restore against a disposable local database, never the live development database.
- Run load checks on the largest supported import/portfolio sizes; record latency and resource consumption rather than guessing thresholds.
- Verify health/readiness, logs, redaction, worker health and failure recovery.

### Phase 5 — Release decision
- Run all workspace tests, typechecks, production build, schema check, browser smoke and financial acceptance.
- Inspect `git diff --check`, changed files and generated artifacts.
- Record each defect with severity, reproduction, fix and rerun evidence.
- Keep the feature matrix separate from release readiness: NOT BUILT/PARTIAL items remain blockers if they are part of the release promise.

## 7. Release gates

**Critical / High blockers:** any wrong financial total, duplicate/phantom allocation, lost reversal history, cross-tenant data exposure, privilege escalation, period-lock bypass, unsafe file access, unaudited financial mutation or silent posting.

**Medium blockers:** broken core workflow with no safe workaround, incomplete export, failed worker status not surfaced, material mobile/accessibility failure.

**Low:** visual defects that do not hide or corrupt actions/data.

The controlled pilot gate requires:
- All features included in the pilot scope are IMPLEMENTED and PASS.
- Every other roadmap feature is clearly marked deferred/partial/not built in product copy.
- Zero open Critical/High defects.
- All critical tenant, financial and period-lock tests pass.
- Fresh-database migration and restore rehearsals pass.
- Production secrets/providers/workers/storage/rate limits/monitoring are reviewed and configured.
- Independent security review and an accountant-led synthetic-to-anonymised sample acceptance are complete.

## 8. Initial QA findings to carry forward

- The last documented workspace baseline was 463 automated tests, typecheck, build, schema check and 21 browser smoke checks. That is a starting baseline, not proof that all 35 features have been tested.
- The existing API financial acceptance script exercises invoice and M-Pesa imports, partial/split payments, overpayment, reversal, audit export and one client-isolation case.
- The existing browser financial acceptance script covers the same main financial lifecycle through the UI.
- The existing browser smoke script covers core navigation, responsive page overflow and a small number of UI controls; it does not complete all 35 feature journeys.
- The Band 5 plan records missing dedicated UI coverage for the close workflow task/template/review actions. Add that before marking the Band 5 UI fully passed.
- Band 4 documents known production integration boundaries listed in section 2. These cannot be cleared by mocked unit tests alone.

## 9. Run log

Append dated runs here with command, environment, count, failures, defect IDs and evidence. Do not overwrite failed runs; retain them and record the fixing run separately.

| Date | Scope | Result | Notes |
|---|---|---|---|
| 2026-12-06 | Initial workspace regression started | RUNNING at plan creation | Result to be recorded after process completion |

## 10. QA execution results: 6 December 2026

### Full automated regression

**PASS: 472 tests, 0 failed, 0 skipped, across 118 test files**, run with `DATABASE_URL` pointed at the isolated local PostgreSQL database `ujumu_qa_20261206`.

| Workspace | Test files | Passed |
|---|---:|---:|
| Reconciliation | 5 | 41 |
| Shared | 3 | 16 |
| Web | 37 | 107 |
| Database | 2 | 8 |
| API | 71 | 300 |
| **Total** | **118** | **472** |

The full run exercised database integration tests instead of allowing them to be skipped for a missing `DATABASE_URL`. The new accountant-operations integration tests were included.

### Browser and financial acceptance

| Run | Result |
|---|---:|
| Responsive/mobile and desktop browser smoke | **21 passed, 0 failed** |
| API-driven synthetic financial acceptance | **18/18 checks passed** |
| Desktop browser-driven financial acceptance | **19/19 checks passed** |
| Mobile browser-driven financial acceptance | **19/19 checks passed** |

The financial journey included invoice and M-Pesa imports, partial payments, a split payment, overpayment capping, allocation replay, reversal linking, allocation reversal, exception resolution, audit-history checks and client isolation.

The added accountant-operations PostgreSQL integration journey passed **2/2 tests**. It persists a synthetic bank statement and eTIMS sales/purchase reports, confirms imports, checks duplicate-upload protection and idempotent confirmation, retrieves batches as the authorised owner, denies an unrelated user, produces reference-based evidence candidates, requires explicit human confirmation, and verifies that review and audit records persist.

The month-end panel has **8 dedicated component tests**, including template generation, task creation, blocking an incomplete required task, submission, reviewer change request, reasoned lock, read-only permissions and a Nairobi business-timezone overdue boundary.

### Static and build verification

| Check | Result |
|---|---|
| `pnpm typecheck` | **PASS** |
| `pnpm build` | **PASS** |
| `pnpm db:check` | **PASS** |
| `git diff --check` | **PASS** |

The production build emitted two non-fatal Rollup warnings about annotation-comment placement inside the installed Zod dependency. The build completed successfully.

### Defects found and corrected during QA

1. **Month-end overdue dates used UTC instead of the client's business timezone.** The business timezone is now returned in the close overview and used by the close panel to calculate overdue status. Coverage exists in both a PostgreSQL integration assertion and the UI component test.
2. **Accountant-import batch detail and confirmation checked the wrong SQL parameter for the user identity.** The shared permission fragments were binding to the batch ID instead of the authenticated user ID in these two three-parameter queries. Both queries now bind to the actual user. The PostgreSQL integration test proves owner access and denial for an unrelated user.
3. **Bank evidence review state was inverted.** The query used `NOT EXISTS` while exposing the result as `isReviewed`. It now uses `EXISTS`; the integration test checks that rows begin unreviewed, become reviewed after explicit confirmation, and leave the reconciliation review queue.

### Feature disposition after implementation and QA inspection

A passing automated suite proves the tested code paths, not the completion of every roadmap promise or production integration. The following roadmap items remain partial or not built:

| Feature | Current disposition | What remains |
|---:|---|---|
| 7 | PARTIAL | Schedule calculations, durable PostgreSQL claim/lease handling, stale-run recovery, the schedule-run executor and `pnpm --filter @ujumu/api reconciliation:schedules:worker` now exist and are integration-tested locally. The worker is not yet deployed/supervised with production monitoring |
| 8 | PARTIAL | Multiple payment accounts exist; branch entities, branch-level membership and branch-scoped reporting are not implemented |
| 9 | PARTIAL | Event/outbox and WhatsApp transport foundation exist; real WhatsApp sending is dry-run/configuration-dependent and no email sender is configured |
| 10 | PARTIAL | Authentication, public API and public document-request rate limits are PostgreSQL-shared; reconciliation completion, exception assignment and document-request creation write events atomically. Selected source-event paths are transactionally coupled, other event-producing mutations need review, and workers require deployment/supervision |
| 11 | PARTIAL | Scoped mobile document-request upload exists; a distinct exception-evidence workflow was not verified |
| 15 | IMPLEMENTED LOCALLY | Monthly/quarterly/annual templates; calendar-safe month-end cadence; idempotent manual DRAFT generation; explicit issue action; audit; DRAFT exclusion from allocation, reminders, PDF, receivables, reconciliation and reports. No automatic issue/send/scheduler. |
| 21 | PARTIAL | Synthetic CSV/XLSX parser and persisted import flow tested; anonymised KRA-export format acceptance is outstanding |
| 22 | PARTIAL | Synthetic sales-to-bank evidence matching and human review tested; authentic sample acceptance and accountant UAT remain |
| 23 | PARTIAL | Synthetic purchase parser and persisted import flow tested; anonymised KRA-export format acceptance is outstanding |
| 24 | PARTIAL | Synthetic purchase-to-bank matching and human review tested; authentic sample acceptance and accountant UAT remain |
| 25 | PARTIAL | Evidence discrepancy flags and human disposition exist; this is not tax advice, statutory determination or filing |
| 31 | PARTIAL | Upload-only expiring client portal exists; a full logged-in client inbox is not implemented |
| 32 | PARTIAL | Bank statement imports, running-balance checks and assisted M-Pesa/eTIMS evidence suggestions exist; general ledger-style bank reconciliation is still a roadmap item |
| 33 | PARTIAL | CSV export profiles and OAuth connection/health-check foundations exist; invoices, expenses, customers and payments are not synchronised to accounting providers |
| 34 | NOT BUILT | Safaricom Daraja C2B integration is not implemented; onboarding, permissions and credentials are prerequisites |
| 35 | NOT BUILT | OCR and advanced anomaly detection are not implemented product capabilities |

The other roadmap areas have implementation and automated-test coverage in the current workspace, but their presence in this green suite should not be mistaken for completed manual acceptance across every role, client configuration and failure mode. Use the individual acceptance rows in section 3 to close those checks.

### Still required before a real-client pilot

- Feature-by-feature accountant UAT for all 35 items, especially branded PDFs, reports, customer statements, alias edge cases, bulk exception handling, permissions and month-end review on the actual UI.
- Anonymised, accountant-approved KRA/eTIMS exports from the intended source systems. Synthetic fixtures are not proof of real-world file compatibility.
- Scheduler, notification and webhook workers tested as deployed processes with restart, retry, duplicate-delivery and lease-recovery scenarios.
- Durable production volume/object-storage adapter, retention policy and backup operations for the already-private local upload workflows; production secrets, email/WhatsApp provider setup and explicit consent/template approval.
- Review of remaining source-event/outbox paths, worker deployment/health, redacted logs, alerting and operational runbooks. Authentication, public API and document-request limits are PostgreSQL-shared.
- Fresh production-like migration and backup/restore rehearsals, import-size/load tests, concurrency tests and an independent security review.
- Explicit pilot scope and product copy that do not promise branches, recurring invoices, full bank reconciliation, accounting data sync, Daraja, OCR or a logged-in client inbox until those capabilities exist and pass QA.

### Run log

| Date | Scope | Result | Evidence |
|---|---|---|---|
| 2026-12-06 | Full workspace suite with isolated PostgreSQL | **472 passed, 0 failed, 0 skipped** | `/tmp/ujumu-qa-final-tests.log` |
| 2026-12-06 | Browser smoke | **21 passed, 0 failed** | `pnpm e2e:smoke` |
| 2026-12-06 | API financial acceptance | **18/18 passed** | `pnpm e2e:financial` |
| 2026-12-06 | Desktop financial browser acceptance | **19/19 passed** | `pnpm e2e:financial-browser` |
| 2026-12-06 | Mobile financial browser acceptance | **19/19 passed** | `UJUMU_E2E_MOBILE=1 pnpm e2e:financial-browser` |
| 2026-12-06 | Typecheck, build, DB schema and diff checks | **All passed** | `/tmp/ujumu-qa-final-static.log` |
| 2026-12-06 | Current working-tree workspace regression | **476 passed, 0 failed, 0 skipped across 119 test files** (API 304, web 107, database 8, shared 16, reconciliation 41) | /tmp/ujumu-final2-tests.log |
| 2026-12-06 | Final working-tree static checks | **Typecheck, production build, Drizzle check, lint and diff check all passed after PostgreSQL auth throttling** | /tmp/ujumu-final2-typecheck.log; /tmp/ujumu-final2-build.log; /tmp/ujumu-final2-dbcheck.log; /tmp/ujumu-final2-lint.log; /tmp/ujumu-final2-diffcheck.log |
| 2026-12-06 | Current working-tree browser smoke | **21/21 passed** | /tmp/ujumu-final2-smoke.log |
| 2026-12-06 | Current working-tree API financial acceptance | **18/18 passed** | /tmp/ujumu-final2-financial-api.log |
| 2026-12-06 | Current working-tree desktop financial browser acceptance | **19/19 passed** | /tmp/ujumu-final2-financial-desktop.log |
| 2026-12-06 | Current working-tree mobile financial browser acceptance | **19/19 passed** | /tmp/ujumu-final2-financial-mobile.log |
| 2026-12-06 | Rate-limit, outbox, webhook lease and overdue-worker terminal-failure checks | **Focused PostgreSQL and route tests passed** | /tmp/ujumu-final-focused-tests.log; /tmp/ujumu-outbox-transactional-tests.log; /tmp/ujumu-overdue-tests.log |
| 2026-12-06 | Authentication rate limits across independent API hook instances | **Passed** | /tmp/ujumu-auth-shared-tests.log |
| 2026-12-06 | Final post-auth-limiter browser and financial acceptance | **Browser smoke 21/21; API 18/18; desktop 19/19; mobile 19/19** | /tmp/ujumu-final2-smoke.log; /tmp/ujumu-final2-financial-api.log; /tmp/ujumu-final2-financial-desktop.log; /tmp/ujumu-final2-financial-mobile.log |
| 2026-12-06 | Final full workspace regression with PostgreSQL integration enabled | **498 passed, 0 failed, 0 skipped across 127 test files** (API 325, web 108, database 8, shared 41, reconciliation 16) | /tmp/ujumu-final4-tests.log |
| 2026-12-06 | Final expanded static checks | **Typecheck, production build, Drizzle schema/migration check, lint and diff check all passed** | /tmp/ujumu-final3-typecheck.log; /tmp/ujumu-final3-build.log; /tmp/ujumu-final3-dbcheck.log; /tmp/ujumu-final3-lint.log; /tmp/ujumu-final3-diffcheck.log |
| 2026-12-06 | Final expanded browser and financial acceptance | **Browser smoke 21/21; API 18/18; desktop 19/19; mobile 19/19** | /tmp/ujumu-final3-smoke.log; /tmp/ujumu-final3-financial-api.log; /tmp/ujumu-final3-financial-desktop.log; /tmp/ujumu-final3-financial-mobile.log |
| 2026-12-06 | New bank reconciliation and storage evidence checks | **Bank suggestions + PostgreSQL one-to-one/period-lock integration; private storage permissions/traversal/symlink tests passed** | /tmp/ujumu-bank-core-final.log; /tmp/ujumu-storage-final-tests.log |
| 2026-12-06 | Reconciliation schedule worker lifecycle | **3 unit tests plus PostgreSQL stale-lease recovery and due-run execution passed** | /tmp/ujumu-schedule-worker-tests.log; /tmp/ujumu-final4-tests.log |
| 2026-12-06 | Final post-recurring-invoice workspace regression | **485 passed, 0 failed, 0 skipped across 122 test files** (API 312, web 108, database 8, shared 16, reconciliation 41) | /tmp/ujumu-post-recurring-tests.log |
| 2026-12-06 | Final post-recurring-invoice static checks | **Typecheck, production build, Drizzle check, lint and diff check all passed** | /tmp/ujumu-post-recurring-typecheck.log; /tmp/ujumu-post-recurring-build.log; /tmp/ujumu-post-recurring-dbcheck.log; /tmp/ujumu-post-recurring-lint.log; /tmp/ujumu-post-recurring-diffcheck.log |
| 2026-12-06 | Final post-recurring-invoice browser and financial acceptance | **Browser smoke 21/21; API 18/18; desktop 19/19; mobile 19/19** | /tmp/ujumu-post-recurring-smoke.log; /tmp/ujumu-post-recurring-financial-api.log; /tmp/ujumu-post-recurring-financial-desktop.log; /tmp/ujumu-post-recurring-financial-mobile.log |
| 2026-12-06 | Recurring-invoice-specific QA | **16 focused checks passed**, including route, calendar, PostgreSQL idempotency/tenant scope, allocation rejection, draft PDF/reminder suppression and invoice UI | /tmp/ujumu-recurring-final-focused-2.log; /tmp/ujumu-recurring-invoice-web-tests.log |


**QA status: automated regression green; not yet a production or real-client release approval.**
