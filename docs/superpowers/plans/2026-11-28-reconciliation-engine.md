# Reconciliation Engine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a deterministic, explainable payment-to-invoice matching engine and persist idempotent reconciliation runs without creating allocations.

**Architecture:** Pure matching logic lives in `packages/reconciliation`; the Fastify reconciliation module loads eligible business-scoped records, invokes the pure engine, and persists run snapshots, proposals and outcomes in one PostgreSQL transaction. The API exposes create/list/detail endpoints. B7 will consume accepted proposals to create allocations.

**Tech Stack:** TypeScript, Vitest, Fastify 5, Zod, PostgreSQL, Drizzle schema/migrations, postgres.js.

**Spec:** `docs/superpowers/specs/2026-11-28-reconciliation-engine-design.md`; product rules in `docs/PRODUCT_SPEC.md` §6–7 and `docs/BETA_BUILD_PLAN.md` B6.

## Global Constraints

- No floating-point arithmetic for money; use `bigint` minor units.
- No allocation writes in B6.
- Matching package must not import Fastify, Drizzle, React, database or API modules.
- Every operation is business-scoped and server-authorized.
- Exact unique references may be automatically accepted as proposals; combined evidence remains suggestion-only.
- Same idempotency key and period returns the same immutable run; different period with same key conflicts.
- Preserve source records and existing allocations; never mutate transactions or invoices during a run.

## Review Focus

- Duplicate exact references: must become ambiguous suggestions, never an automatic match.
- Overpayment: must remain review-only and must not consume more than the invoice outstanding snapshot.
- Partially allocated transactions/invoices: only effective remaining balances may participate.
- Reversal-linked transactions: excluded from eligible input.
- Concurrent retries with the same idempotency key: only one run and one proposal/result set may persist.

---

### Task 1: Pure reconciliation domain types and deterministic matching

**Files:**
- Modify: `packages/reconciliation/src/types/index.ts`
- Modify: `packages/reconciliation/src/rules/index.ts`
- Modify: `packages/reconciliation/src/candidates/index.ts`
- Modify: `packages/reconciliation/src/matching/index.ts`
- Test: `packages/reconciliation/src/matching/match-transactions.test.ts`

**Interfaces:**
- Produces `reconcileTransactions(input: ReconciliationInput): ReconciliationResult`.
- Transaction input includes `availableMinor`, `payerName`, and `payerPhone`.
- Invoice input includes customer name/phone, issue/due dates and outstanding minor units.
- Each transaction outcome carries `MATCHED | SUGGESTED | AMBIGUOUS | UNMATCHED | INSUFFICIENT_DATA` plus a reason and candidate count.
- Each proposal carries `rule`, `confidence`, `status`, `proposedAmountMinor`, and explanation.

- [ ] Write tests for exact receipt, exact account reference, duplicate references, partial payment, overpayment, combined evidence, insufficient data, unmatched records, multiple payments to one invoice, currency mismatch and deterministic ordering.
- [ ] Run the new test file and verify it fails because `reconcileTransactions` is not implemented.
- [ ] Implement normalized exact rules, deterministic candidate generation and projected invoice balances using only `bigint`.
- [ ] Run the new test file and the reconciliation package test suite; verify all pass.

### Task 2: Reconciliation persistence schema

**Files:**
- Modify: `packages/database/src/schema/reconciliation.ts`
- Modify: `packages/shared/src/enums/index.ts`
- Create: migration generated under `packages/database/src/migrations/`
- Test: database schema/migration checks.

**Interfaces:**
- `reconciliation_runs.idempotency_key` is unique per business and `rules_version` records the deterministic rule set.
- `reconciliation_results` stores a source snapshot as well as its explanation.
- `match_proposals` has a unique run/transaction/invoice key.
- `reconciliation_results` stores one transaction outcome or unpaid-invoice snapshot per run, with explanation and optional outstanding amount.

- [ ] Add schema assertions/migration expectations for the idempotency and result constraints.
- [ ] Run the focused database tests/check before generating the migration; verify the new schema test fails.
- [ ] Add the result outcome enum, schema table, foreign keys, checks and indexes; generate the migration.
- [ ] Apply the migration to the local test database and run Drizzle checks.

### Task 3: Business-scoped reconciliation repository

**Files:**
- Create: `apps/api/src/modules/reconciliation/reconciliation.repository.ts`
- Create: `apps/api/src/modules/reconciliation/reconciliation.integration.test.ts`

**Interfaces:**
- `loadInput(businessId, userId, period)` returns eligible transactions with unallocated balances and invoices with outstanding balances.
- `createRunWithResults(input)` persists the run, proposals and results atomically; it returns the existing run on a same-key/same-period retry and rejects a same-key/different-period retry.
- `listRuns(businessId, userId)` and `findRun(businessId, runId, userId)` are read-only and membership-scoped.

- [ ] Write PostgreSQL tests for business isolation, allocation/reversal-aware available balances, void/paid/reversed exclusions, idempotent retries, conflicting key reuse, proposal uniqueness, result snapshots and zero allocation writes.
- [ ] Run the focused integration test and verify it fails because the repository is absent.
- [ ] Implement SQL queries and transaction-safe persistence; use effective allocation amounts after allocation reversals.
- [ ] Run the focused integration test and database package tests; verify all pass.

### Task 4: Reconciliation service and HTTP API

**Files:**
- Create: `apps/api/src/modules/reconciliation/reconciliation.schemas.ts`
- Create: `apps/api/src/modules/reconciliation/reconciliation.service.ts`
- Create: `apps/api/src/modules/reconciliation/reconciliation.routes.ts`
- Create: `apps/api/src/modules/reconciliation/reconciliation.routes.test.ts`
- Modify: `apps/api/src/app.ts`
- Modify: `apps/api/src/routes/v1/index.ts`

**Interfaces:**
- `POST /api/v1/businesses/:businessId/reconciliation/runs` accepts `idempotencyKey` and optional `periodStart`/`periodEnd`.
- `GET /api/v1/businesses/:businessId/reconciliation/runs` returns recent run summaries.
- `GET /api/v1/businesses/:businessId/reconciliation/runs/:runId` returns the run, proposals and outcome snapshots.
- Owners, business administrators and accountants can create; viewers can read only.

- [ ] Write route tests for authentication, invalid periods, role restrictions, idempotent response and run detail.
- [ ] Run the route test and verify it fails because the routes are absent.
- [ ] Implement service orchestration, Zod validation, route registration and safe response serialization.
- [ ] Run reconciliation API route and integration tests; verify all pass.

### Task 5: Final verification and documentation

**Files:**
- Modify: `docs/BETA_PROGRESS.md`
- Modify: `docs/QA_TRACKER.md`
- Modify: `docs/BETA_BUILD_PLAN.md` only if implementation boundaries changed.

- [ ] Run workspace typecheck, all tests with local PostgreSQL, all builds, Drizzle check and `git diff --check`.
- [ ] Review the B6 acceptance criteria against persisted behavior and test evidence.
- [ ] Record the exact test counts, migration and any deferred limitations in the progress ledger.
