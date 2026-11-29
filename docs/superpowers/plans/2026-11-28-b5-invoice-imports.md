# B5.3 Invoice Imports

**Goal:** Import invoice CSV/XLSX files through the same safe, traceable workflow used for M-Pesa statements.

**Specification:** `docs/BETA_BUILD_PLAN.md` (B5), `docs/PRODUCT_SPEC.md`, `docs/ARCHITECTURE.md`, and the B4 implementation in `apps/api/src/modules/imports/`.

**Constraints:** Reuse the existing CSV/XLSX parser, private storage, upload limits, source-row preservation, import history and human-review patterns. Invoice imports have no payment account. Use integer minor units. Do not auto-merge customers by name alone. Exact invoice-number and payment-reference duplicates must be blocked. Imported invoices begin OPEN and are not allocated to payments automatically.

## Task 1: Invoice import backend

- Generalize import-batch creation for `INVOICES` with nullable payment account and a business/type/file-hash uniqueness rule.
- Add invoice column mapping and row normalization for invoice number, amount, issue/due dates, customer name/contact/reference, payment reference and description.
- Match customers only by exact external reference or an unambiguous exact phone+name match; otherwise create a new customer without silently merging ambiguous records.
- Detect duplicate invoice numbers and payment references within the file and existing business invoices.
- Add explicit, atomic invoice-import confirmation that creates any required customer, invoice, import-row state, batch totals and audit event together.
- Add API and PostgreSQL tests for file dedupe, mapping, row validation, customer resolution, unique constraints, concurrent confirmation and rollback.

**Expected files:** `apps/api/src/modules/imports/**`, invoice service/repository, shared import contracts, database migrations and tests.

## Task 2: Invoice import UI

- Add an invoice-import workflow linked from Invoices and/or Imports.
- Reuse upload, mapping, preview, validation, duplicate review and explicit confirmation patterns.
- Show created, duplicate and rejected counts; retain source-row traceability.
- Add frontend hook and page tests.

**Expected files:** `apps/web/src/features/imports/**`, `apps/web/src/features/invoices/**`, router/navigation and tests.

## Verification

Run invoice import API tests with local PostgreSQL, frontend import tests, workspace typecheck/build, Drizzle check and `git diff --check`. Do not commit or push without explicit authorization.
