# B7 Financial Operations Implementation Plan

> Follow the repository's test-first, one-task-at-a-time implementation workflow. Do not edit applied migrations.

**Goal:** Safely commit reconciliation proposals, create manual partial/split allocations, reverse allocations, link imported reversals and manage exception cases.

**Architecture:** A dedicated Fastify financial-operations module orchestrates business-scoped operations. PostgreSQL transactions and row locks enforce aggregate financial invariants. The database remains authoritative for effective balances.

- **Design:** `docs/superpowers/specs/2026-11-28-financial-operations-design.md`
- **Product rules:** `docs/PRODUCT_SPEC.md` sections 6 and 7.
- **Milestone:** `docs/BETA_BUILD_PLAN.md` B7.

## Global constraints

- No floating-point arithmetic for money.
- Never exceed a transaction's available amount or an invoice's outstanding balance.
- Preserve overpayments as unallocated value.
- Same-business relationships only.
- Same key/same payload is idempotent; same key/different payload conflicts.
- Use stable row-lock ordering and re-check authorization inside write transactions.
- Allocation reversals are append-only and distinct from imported transaction reversals/refunds.
- No automatic reversal of allocations; affected invoice allocations require explicit review.
- Every financial state change writes an audit event in the same transaction.

## Task 1: Schema support for idempotent financial operations

- [x] Add nullable `matchProposalId` to allocations with a business-scoped FK and unique constraint, preventing a proposal from being allocated twice.
- [x] Add idempotency key and request fingerprint to allocations and allocation reversals, with business-scoped unique indexes.
- [x] Add indexes/constraints needed for active exception deduplication without changing historical rows.
- [x] Add schema tests proving constraints and relationship scope.
- [x] Generate a new migration; inspect SQL; apply to local PostgreSQL; run Drizzle check and integration tests.

## Task 2: Allocation domain service and repository

- [x] Write PostgreSQL tests for manual allocation, partial payment, split payment, amount bounds, invoice bounds and role checks.
- [x] Write concurrency tests where different requests compete for the last available transaction or invoice balance.
- [x] Write idempotency tests for identical retries and conflicting payload reuse.
- [x] Implement transactional row locks in stable order and effective-balance queries.
- [x] Implement manual allocation with audit event.
- [x] Implement proposal acceptance with proposal status validation, stale-balance revalidation and unique proposal allocation.
- [x] Implement proposal rejection with business/run scope, pending-status validation and an audit reason.
- [x] Ensure partial allocations and one-payment-to-many-invoice workflows work through multiple allocation records.
- [x] Run focused integration and route tests.

## Task 3: Allocation reversal and imported transaction reversal linking

- [x] Write tests for partial/full allocation reversal, over-reversal rejection, concurrent reversal and idempotency.
- [x] Implement append-only allocation reversal with reason, actor, audit event and invoice balance restoration.
- [x] Test valid and repeated transaction-reversal links and aggregate linked-reversal amount limits.
- [x] Add negative tests for wrong transaction type/direction and cross-business reversal-link attempts.
- [x] Implement explicit linking of imported REVERSAL/REFUND debit rows to original PAYMENT credit rows.
- [x] Create a REVERSAL_REVIEW case when the original payment has effective allocations. Do not automatically reverse them.
- [x] Verify linked reversals remain excluded from new reconciliation input.

## Task 4: Exception inbox and resolution workflow

- [x] Write tests for business-scoped list/filter, assignment, status transitions and resolution notes; audit events are persisted transactionally.
- [x] Create or reuse active cases from reconciliation results without duplicating them on reruns.
- [x] Create partial-payment cases from allocation outcomes. Overpayment cases remain open.
- [x] Support assignment, IN_REVIEW, RESOLVED and DISMISSED transitions with actor attribution.
- [x] Ensure resolving a case never silently changes financial balances.
- [x] Verify workspace/business isolation and viewer permissions for financial operations and exception inbox mutations.

## Task 5: Final verification and documentation

- [x] Rerun all API, web, database, shared and reconciliation tests sequentially against local PostgreSQL after the final B7 changes (218 passed, zero skipped).
- [x] Rerun workspace typecheck, builds, Drizzle check and `git diff --check` after the final B7 changes.
- [x] Review SQL lock ordering, idempotency rechecks, proposal uniqueness, transaction/invoice bounds and reversal-aware effective balances.
- [x] Update `docs/BETA_PROGRESS.md` and `docs/QA_TRACKER.md` with exact evidence and deferred boundaries.

## Review focus

- A transaction and invoice each have only one unit of available/outstanding balance, regardless of concurrent API calls.
- A request retry cannot create another allocation or reversal.
- Reusing an idempotency key with different input is a conflict.
- Proposal acceptance cannot exceed current available/outstanding amounts; explicit partial acceptance leaves excess unallocated.
- Rejected, consumed or stale proposals cannot create another allocation.
- Overpayment exceptions are deduplicated, refreshed as funds are allocated, reopened when a reversal restores unallocated funds, and resolved only when no unallocated excess remains.
- Overpayment excess remains unallocated.
- Reversing an allocation restores both transaction availability and invoice outstanding balance without deleting history.
- Linking a reversal does not silently rewrite prior allocations.
- No user can move money between businesses by supplying foreign IDs.


## Current implementation checkpoint (2026-11-28)

B7 financial operations implementation and full workspace verification are complete. Final run: API 137, web 42, database 8, shared 16 and reconciliation 15; 218 passed, zero skipped. Workspace typechecks, builds, Drizzle check and git diff check passed. Invoice exception state is recalculated after allocation and reversal; the frontend bundle-size advisory remains deferred to B8.
