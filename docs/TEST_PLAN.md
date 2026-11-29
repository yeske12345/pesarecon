# Ujumu
## Test Plan

**Document:** TEST_PLAN.md  
**Version:** 0.1  
**Status:** Draft for review

---

# 1. Purpose

This document defines the testing strategy for Ujumu.

The objective is to verify that the application:

- Imports financial records accurately.
- Preserves original source data.
- Matches payments to invoices correctly.
- Handles partial payments and overpayments.
- Prevents duplicate financial records.
- Protects business data from unauthorised access.
- Maintains financial integrity under concurrent operations.
- Provides reliable exception handling and reporting.

Financial correctness and data isolation take priority over visual polish.

# 2. Testing Stack

| Area | Tool |
|---|---|
| Unit testing | Vitest |
| API integration testing | Vitest |
| HTTP route testing | Fastify inject |
| Database integration testing | Vitest + PostgreSQL |
| Frontend component testing | Vitest + React Testing Library |
| End-to-end testing | Playwright |
| Type checking | TypeScript |
| Code quality | ESLint |

Tests must run locally and through the repository's CI workflow.

PostgreSQL integration tests must use PostgreSQL, not SQLite or an in-memory substitute.

# 3. Testing Levels

## 3.1 Unit Tests

Test individual functions and modules independently.

Examples:
- Transaction normalization.
- Source fingerprint generation.
- Duplicate detection.
- Matching rules.
- Allocation calculations.
- Invoice balance calculations.
- Reversal calculations.
- Currency conversion to minor units.
- Import validation.

Business logic in `packages/reconciliation` must be testable without a database or HTTP server.

## 3.2 Integration Tests

Test multiple application components working together.

Examples:
- Importing a file and creating normalized transactions.
- Creating invoices from imported records.
- Running reconciliation and storing proposals.
- Accepting a proposal and creating an allocation.
- Reversing an allocation.
- Resolving an exception.
- Enforcing business-level access restrictions.

These tests must use a real PostgreSQL test database.

## 3.3 End-to-End Tests

Test complete user workflows through the application interface.

Examples:
- Registering and creating a workspace.
- Adding a client business.
- Importing a statement.
- Mapping columns.
- Importing invoices.
- Running reconciliation.
- Reviewing suggestions.
- Resolving exceptions.
- Exporting results.

# 4. Reconciliation Engine Tests

The reconciliation engine is a critical component.

Its tests must verify deterministic behaviour.

## 4.1 Exact Receipt Code Matching

| Test | Expected result |
|---|---|
| Transaction receipt matches one invoice reference | High-confidence match |
| Receipt code does not exist in invoice records | No match |
| Multiple invoices contain the same reference | Ambiguous result |
| Receipt code is missing | Other eligible rules may be evaluated |
| Receipt code contains surrounding whitespace | Normalization handles whitespace |
| Receipt code differs in letter case | Behaviour follows the documented normalization rule |

Receipt codes must not be silently modified in a way that creates false matches.

## 4.2 Account Reference Matching

| Test | Expected result |
|---|---|
| Exact account reference matches one invoice | High-confidence candidate |
| Reference matches no invoice | No match |
| Reference matches multiple invoices | Ambiguous result |
| Reference is missing | Other rules may be evaluated |
| Reference contains formatting differences | Only documented normalization is applied |

## 4.3 Probabilistic Candidate Matching

Amount, phone number and transaction time may help identify candidates.

They must not automatically establish identity without sufficient evidence.

| Test | Expected result |
|---|---|
| Amount and phone match one invoice | Candidate suggestion |
| Amount matches but phone differs | Lower-confidence or unmatched |
| Amount matches multiple invoices | Ambiguous result |
| Phone is missing | No unsupported identity assumption |
| Transaction time falls outside the configured window | Candidate rejected |
| Similar names appear on multiple invoices | Human review |

The engine must explain why a candidate was suggested.

## 4.4 Matching Safety

Mandatory tests:

- One payment must not be automatically allocated to multiple invoices beyond its available amount.
- An invoice must not receive allocations beyond its outstanding balance.
- A low-confidence candidate must not be automatically accepted.
- An ambiguous candidate must not be automatically accepted.
- Re-running reconciliation must not create duplicate allocations.
- Existing manual allocations must be respected.
- Reconciliation must not alter original transaction records.

# 5. Allocation Tests

These tests verify the financial core of Ujumu.

## 5.1 Partial Payments

Scenario:

Invoice amount: KES 10,000.

Payments:
- Payment A: KES 4,000.
- Payment B: KES 3,000.
- Payment C: KES 3,000.

Expected result:

- Three allocations exist.
- Total effective allocations equal KES 10,000.
- Outstanding invoice balance equals zero.
- Invoice status becomes PAID.

## 5.2 One Payment Across Multiple Invoices

Scenario:

Payment amount: KES 15,000.

Invoices:
- Invoice A: KES 10,000.
- Invoice B: KES 5,000.

Expected result:

- Two allocations exist.
- Both invoices are fully paid.
- No unallocated payment balance remains.

## 5.3 Overpayment

Scenario:

Invoice amount: KES 10,000.

Payment amount: KES 12,000.

Expected result:

- Maximum allocation is KES 10,000.
- Remaining KES 2,000 stays unallocated.
- An overpayment exception is created where appropriate.
- No financial value disappears.

## 5.4 Allocation Reversal

Scenario:

An allocation of KES 5,000 is reversed.

Expected result:

- Original allocation remains.
- Reversal record is created.
- Effective allocation becomes zero.
- Transaction available balance increases by KES 5,000.
- Invoice outstanding balance increases by KES 5,000.
- Audit event records the action.

## 5.5 Invalid Allocations

The following must fail:

- Zero-value allocation.
- Negative allocation.
- Allocation exceeding available payment balance.
- Allocation exceeding invoice outstanding balance.
- Allocation against a voided invoice.
- Allocation across different businesses.
- Allocation against an ineligible reversed payment.

# 6. Import Tests

## 6.1 CSV Import

Test:

- Valid CSV.
- Empty CSV.
- Missing required columns.
- Incorrect column names.
- Different column ordering.
- UTF-8 data.
- Unexpected characters.
- Empty rows.
- Duplicate rows.
- Invalid dates.
- Invalid monetary amounts.
- Missing receipt codes.
- Missing account references.
- Large files within the documented upload limit.
- UTF-8 BOM.
- Quoted commas and embedded delimiters.
- Rows with inconsistent column counts.
- File extension/MIME mismatch.
- File exceeding byte, row or column limits.

Expected behaviour:

- Valid rows are accepted.
- Invalid rows are reported.
- Original source data is preserved.
- Processing errors are traceable to individual rows.
- Invalid records do not silently enter the financial ledger.

## 6.2 XLSX Import

Test:

- Valid workbook.
- Missing worksheet.
- Empty worksheet.
- Multiple worksheets.
- Incorrect headers.
- Unexpected cell types.
- Formula cells.
- Blank rows.
- Invalid date cells.
- Invalid monetary values.
- Large workbooks within the documented upload limit.
- XLSX archive with excessive declared expanded size.
- Encrypted and ZIP64 workbooks.
- Formula cells with cached results.

The current beta rejects workbooks with more than one non-empty worksheet rather than silently selecting one. The parser must not execute macros or treat spreadsheet formulas as trusted instructions. Formula cells are retained as formula text, not evaluated.

## 6.3 Column Mapping

Test:

- Correct automatic mapping for common Safaricom headings.
- Manual mapping.
- Mapping persistence on the import batch.
- Re-mapping after a failed validation.
- Missing required fields.
- Duplicate column mapping.
- Invalid field mapping.
- Saving and reusing a mapping configuration where supported.

A user must be able to review the mapping before confirming an import.

## 6.4 Import Idempotency

Mandatory tests:

1. Import a statement file.
2. Import the identical file again.
3. Verify that no duplicate financial transactions are created.
4. Import a different file containing overlapping transactions.
5. Verify duplicate detection.
6. Import legitimate transactions with similar amounts and timestamps.
7. Verify that they are not incorrectly discarded.

The test suite must distinguish exact duplicates from possible duplicates. The current beta blocks identical file uploads and exact receipt-code duplicates within a business. It deliberately does not auto-drop amount/phone/time-only similarities. Human review for rows without receipt codes remains outstanding.

## 6.5 Confirmation and Source Provenance

Test:

- Confirm a batch containing valid, rejected and exact-duplicate rows.
- Verify only valid rows create transactions.
- Verify each created transaction references its import row.
- Verify original raw rows, source headers and mapping remain available.
- Verify batch accepted/rejected/duplicate counts and completion status.
- Verify one audit event is written for confirmation.
- Confirm the same batch twice and verify the second request cannot create more transactions.
- Confirm two overlapping batches concurrently with the same receipt code and verify the unique constraint prevents a second transaction.
- Detect a possible duplicate without a receipt code using amount, normalized phone, direction and a two-minute time window.
- Verify possible-duplicate confirmation is blocked until a user chooses Import or Skip.
- Verify Import decision restores the row to VALID and Skip marks it DUPLICATE, with an audit event.
- Force a database failure during confirmation and verify that transactions, row states, batch state and audit event all roll back together.

Confirmation must be one database transaction. Exact receipt-code and source-fingerprint uniqueness are enforced by PostgreSQL, not only by frontend checks.

# 7. Database Integrity Tests

These tests use PostgreSQL.

## 7.1 Referential Integrity

Verify that:

- Transactions reference valid businesses.
- Invoices reference valid businesses.
- Payment accounts belong to their transaction's business.
- Customers belong to their invoice's business.
- Allocations connect records from the same business.
- Reversals reference valid allocations.
- Reconciliation proposals reference valid records.
- Import rows reference valid batches.

Invalid relationships must be rejected.

## 7.2 Monetary Integrity

Verify:

- Monetary values are stored as integer minor units.
- No floating-point rounding changes financial values.
- Allocation totals are calculated correctly.
- Reversal totals are calculated correctly.
- Invoice balances are correct after every allocation operation.
- Transaction balances are correct after every allocation operation.

## 7.3 Concurrency

Simulate simultaneous allocation requests.

Example:

An invoice has KES 5,000 outstanding.

Two requests attempt to allocate KES 4,000 simultaneously.

Expected result:

- At most one request succeeds in full.
- The second request is rejected or safely handled against the updated balance.
- The invoice never becomes overallocated.
- The transaction never becomes overallocated.
- No partial database writes are left behind.

Test concurrent requests against the same transaction and against the same invoice.

## 7.4 Transaction Rollback

Verify that if a financial operation fails partway through:

- No partial allocation is committed.
- No incorrect balance is persisted.
- No incomplete audit record is left behind.
- The database remains consistent.

# 8. Business Isolation and Security Tests

Business data isolation is a release-blocking requirement.

Create two separate workspaces with different businesses and users.

Attempt to access another business's data through:

- Direct API requests.
- Guessed UUIDs.
- Modified URL parameters.
- Modified request bodies.
- Export endpoints.
- Import endpoints.
- Reconciliation endpoints.
- Exception endpoints.

Expected result:

- Unauthorised access is rejected.
- No protected data is returned.
- No cross-business financial modification is possible.

Also test:

- Expired sessions.
- Revoked sessions.
- Invalid session tokens.
- Unauthenticated requests.
- Insufficient business permissions.
- Inactive users.
- CSRF protections where applicable.
- Upload size restrictions.
- File type validation.
- Sensitive data exclusion from application logs.

Do not rely on hiding frontend controls as an access-control mechanism.

# 9. Exception Management Tests

Verify that the system can:

- Create unmatched payment exceptions.
- Create ambiguous match exceptions.
- Create partial payment exceptions.
- Create overpayment exceptions.
- Create potential duplicate exceptions.
- Assign exceptions to users.
- Change exception status.
- Record resolution notes.
- Resolve exceptions.
- Dismiss exceptions.
- Preserve exception history.

Resolving an exception must not silently change a transaction or invoice.

Where resolution involves a financial action, that action must use the normal validated financial operation.

# 10. Audit Tests

Verify that important actions create audit events.

Mandatory actions:

- Business creation.
- Payment account creation.
- Import confirmation.
- Reconciliation execution.
- Allocation creation.
- Allocation reversal.
- Exception resolution.
- Permission changes.

Verify that:

- Audit events identify the actor where available.
- Audit events have timestamps.
- Financial actions have traceable entity references.
- Normal application operations cannot edit or delete historical audit events.
- Sensitive data is not unnecessarily logged.

# 11. Reporting and Export Tests

Verify:

- Transaction totals.
- Invoice totals.
- Allocated amounts.
- Unallocated amounts.
- Outstanding invoice balances.
- Reversal-adjusted balances.
- Exception counts.
- Reconciliation summaries.

Export tests:

- CSV export contains the correct records.
- XLSX export contains the correct records.
- Export totals match the database.
- Exports respect business access restrictions.
- Empty reports are handled correctly.
- Special characters are preserved.
- Spreadsheet exports mitigate formula injection from untrusted text fields.

# 12. Frontend Tests

Test important interface behaviour:

- Forms validate required fields.
- Loading states display correctly.
- API errors are communicated.
- Empty states are handled.
- Import progress is visible.
- Column mapping is understandable.
- Financial balances update after successful operations.
- Tables handle larger datasets.
- Filters return the expected records.
- Destructive actions require confirmation.
- Users cannot access unauthorised business pages.

Financial figures displayed in the frontend must agree with server-calculated values.

# 13. End-to-End Scenarios

## E2E-01: First-Time Setup

1. Register a user.
2. Create a workspace.
3. Create a business.
4. Create a payment account.
5. Verify that the dashboard displays the business.

Expected result: the user can access their new business.

## E2E-02: Standard Reconciliation

1. Upload a synthetic M-Pesa statement.
2. Map the transaction columns.
3. Review validation results.
4. Confirm the import.
5. Upload an invoice file.
6. Review invoice validation.
7. Confirm the import.
8. Run reconciliation.
9. Review proposed matches.
10. Accept an eligible proposal.
11. Verify the resulting invoice balance.

Expected result: the payment is correctly allocated and traceable.

## E2E-03: Partial Payment

1. Import an invoice for KES 10,000.
2. Import a payment for KES 4,000.
3. Reconcile.
4. Allocate KES 4,000.
5. Import another payment for KES 6,000.
6. Reconcile again.
7. Allocate the remaining amount.

Expected result: the invoice becomes fully paid without duplicating the original allocation.

## E2E-04: Ambiguous Payment

1. Create multiple invoices with similar payment details.
2. Import a transaction that could match either invoice.
3. Run reconciliation.
4. Review the candidate suggestions.

Expected result: the system requests human review rather than choosing arbitrarily.

## E2E-05: Duplicate Import

1. Import a statement.
2. Import the same statement again.
3. Review duplicate detection results.

Expected result: no duplicate financial transaction is created.

## E2E-06: Cross-Business Isolation

1. Create two businesses.
2. Import financial records into both.
3. Authenticate as a user authorised for only one business.
4. Attempt to access the other business's transactions and invoices.

Expected result: access is rejected.

## E2E-07: Allocation Reversal

1. Create an invoice.
2. Import a payment.
3. Allocate the payment.
4. Reverse the allocation.
5. Review the invoice and transaction balances.
6. Inspect the audit history.

Expected result: the financial state is corrected without deleting the original allocation.

# 14. Synthetic Test Fixtures

Maintain reusable synthetic datasets under:

`tests/fixtures/`

Suggested structure:

```text
tests/
├── fixtures/
│   ├── statements/
│   │   ├── valid-paybill.csv
│   │   ├── valid-till.csv
│   │   ├── missing-reference.csv
│   │   ├── duplicate-transactions.csv
│   │   ├── invalid-amounts.csv
│   │   └── malformed-statement.csv
│   ├── invoices/
│   │   ├── valid-invoices.csv
│   │   ├── duplicate-invoices.csv
│   │   └── invalid-invoices.csv
│   └── workbooks/
│       ├── valid-statement.xlsx
│       └── malformed-statement.xlsx
├── unit/
├── integration/
└── e2e/
```

Fixtures must contain synthetic data only.

# 15. Test Execution Strategy

## During Development

Run the relevant unit tests whenever business logic changes.

Run integration tests whenever database operations, API routes or financial workflows change.

Run frontend tests whenever relevant components or user interactions change.

## Before Completing a Milestone

Run:

1. TypeScript type checking.
2. Relevant unit tests.
3. Relevant integration tests.
4. Existing regression tests.
5. Relevant end-to-end tests.

## Before Release

Run the complete test suite against a clean PostgreSQL test database.

Verify database migrations, financial invariants, access restrictions and end-to-end workflows.

# 16. Release-Blocking Conditions

Ujumu must not be considered ready for an MVP pilot if any of the following are unresolved:

- Cross-business data leakage.
- Incorrect financial balances.
- Duplicate financial records caused by repeated imports.
- Allocation amounts exceeding available payment amounts.
- Allocation amounts exceeding invoice balances without explicit adjustment.
- Incorrect reversal calculations.
- Silent loss of imported source records.
- Automatic acceptance of ambiguous matches.
- Untraceable financial changes.
- Broken database migrations.

A visually complete application is not a successful release if these conditions fail.

# 17. Definition of Done

A feature is complete only when:

- Its acceptance criteria are met.
- Relevant tests exist.
- Tests pass.
- Type checking passes.
- Financial and access-control implications have been reviewed.
- Errors are handled appropriately.
- No unrelated functionality has regressed.
- The QA tracker has been updated.

**Core principle: Ujumu must prefer an unresolved transaction over a confidently incorrect financial match.**