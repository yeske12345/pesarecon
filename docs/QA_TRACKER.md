# PesaRecon
## Quality Assurance & Development Tracker

**Document:** QA_TRACKER.md  
**Version:** 0.1  
**Status:** Active tracking document

---

# 1. Purpose

This document tracks PesaRecon development progress and quality.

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
| M1 | Shared foundation and database | NOT STARTED |
| M2 | Authentication and workspace management | NOT STARTED |
| M3 | Businesses and payment accounts | NOT STARTED |
| M4 | Statement and invoice imports | NOT STARTED |
| M5 | Reconciliation engine | NOT STARTED |
| M6 | Exceptions and financial operations | NOT STARTED |
| M7 | Dashboard, reports and exports | NOT STARTED |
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

- [ ] Configure PostgreSQL development environment.
- [ ] Configure Drizzle ORM.
- [ ] Establish database connection.
- [ ] Configure database migrations.
- [ ] Create initial schema.
- [ ] Implement shared enums.
- [ ] Implement shared Zod schemas.
- [ ] Establish API error conventions.
- [ ] Establish structured logging.
- [ ] Establish request ID handling.
- [ ] Add database health check.
- [ ] Add migration scripts.
- [ ] Create synthetic test database setup.

### Acceptance Criteria

- [ ] Application connects to PostgreSQL.
- [ ] Migrations execute successfully.
- [ ] Migrations work against a clean database.
- [ ] Shared packages compile.
- [ ] Database integration tests pass.
- [ ] No credentials are committed.

**Status:** NOT STARTED

---

## M2: Authentication and Workspace Management

**Goal:** Support secure user accounts and workspaces.

### Tasks

- [ ] User registration.
- [ ] Login.
- [ ] Logout.
- [ ] Password hashing.
- [ ] Session creation.
- [ ] Session validation.
- [ ] Session revocation.
- [ ] Authentication middleware.
- [ ] Workspace creation.
- [ ] Workspace membership.
- [ ] Workspace role validation.
- [ ] Protected frontend routes.

### Acceptance Criteria

- [ ] Users can register and log in.
- [ ] Invalid credentials are rejected.
- [ ] Expired sessions are rejected.
- [ ] Revoked sessions are rejected.
- [ ] Unauthenticated users cannot access protected endpoints.
- [ ] Workspace membership is enforced.
- [ ] Authentication tests pass.

**Status:** NOT STARTED

---

## M3: Businesses and Payment Accounts

**Goal:** Allow accountants to manage multiple client businesses.

### Tasks

- [ ] Create business.
- [ ] List businesses.
- [ ] View business details.
- [ ] Edit business details.
- [ ] Activate/deactivate business.
- [ ] Add payment account.
- [ ] Edit payment account.
- [ ] List payment accounts.
- [ ] Business membership management.
- [ ] Business access middleware.
- [ ] Business-scoped database queries.
- [ ] Business isolation tests.

### Acceptance Criteria

- [ ] One workspace can manage multiple businesses.
- [ ] Businesses have independent financial records.
- [ ] Payment accounts belong to the correct business.
- [ ] Unauthorised users cannot access business records.
- [ ] Cross-business access tests pass.

**Status:** NOT STARTED

---

## M4: Statement and Invoice Imports

**Goal:** Import and validate payment statements and invoices.

### Tasks

- [ ] CSV upload.
- [ ] XLSX upload.
- [ ] File validation.
- [ ] Upload size limits.
- [ ] Private file storage.
- [ ] File hashing.
- [ ] Import batch creation.
- [ ] CSV parsing.
- [ ] XLSX parsing.
- [ ] Column detection.
- [ ] Manual column mapping.
- [ ] Import preview.
- [ ] Row validation.
- [ ] Error reporting.
- [ ] Original row preservation.
- [ ] Transaction normalization.
- [ ] Invoice normalization.
- [ ] Duplicate detection.
- [ ] Import confirmation.
- [ ] Import history.

### Acceptance Criteria

- [ ] Valid CSV files import correctly.
- [ ] Valid XLSX files import correctly.
- [ ] Invalid rows are reported.
- [ ] Original source rows remain accessible.
- [ ] Duplicate imports do not create duplicate financial records.
- [ ] Potential duplicates can be reviewed.
- [ ] Imported transactions retain their source provenance.
- [ ] Import tests pass.

**Status:** NOT STARTED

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
| Product specification | Drafted |
| Architecture | Drafted |
| Database design | Drafted |
| Test plan | Drafted |
| QA tracker | Active |
| Repository | Workspace foundation integrated; verification passed |
| Application implementation | Frontend/API/database foundations only; product workflows remain |
| Automated tests | Workspace suites pass; PostgreSQL integration verified |
| Deployment | Not started |

**Current milestone:** M0.4 and M0.5 integration verification passed.

**Next action:** Proceed to M1 shared foundation acceptance and continue
implementing product workflows only after their milestone requirements are met.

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