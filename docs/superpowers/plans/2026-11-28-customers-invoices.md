# Customers and Invoices Implementation Plan

> **For agentic workers:** Execute this plan task-by-task with test-driven development. The user explicitly authorized continuing the approved Ujumu beta plan and delegated implementation to ChatGPT.

**Goal:** Replace invoice demo data with business-scoped customer and invoice records, manual entry, safe CSV/XLSX invoice imports, and allocation-derived balances.

**Architecture:** Add a focused invoices API module for customer/invoice CRUD and invoice imports. Reuse the existing private file parser, import batches/rows and provenance model; invoice imports have no payment account. Keep amounts in integer minor units, use DB transactions for invoice creation/import confirmation, and derive paid/outstanding/status from allocations and reversals rather than accepting client-supplied balances.

**Tech Stack:** Existing pnpm monorepo, Fastify, Zod, PostgreSQL, Drizzle, React, TanStack Query, Vitest, Fastify inject.

**Spec:** `docs/BETA_BUILD_PLAN.md` B5; `docs/PRODUCT_SPEC.md` sections 4.4, 5.4, 7 and 8; `docs/DATABASE_DESIGN.docx` customer, invoice and import schemas.

## Global Constraints

- Every financial record belongs to one client business; enforce workspace/business authorization on every query and mutation.
- Store money as integer minor units, never floating-point values.
- Invoice identifiers are unique within a business; duplicate rows must be reviewable/rejected, never silently overwritten.
- Preserve uploaded source files and raw import rows; retain invoice-to-import-row provenance.
- Invoice balances are derived from effective allocations less allocation reversals; do not accept paid/outstanding/status from the client or imported file.
- Invoice import does not require a payment account.
- Use existing stack and dependencies; no new infrastructure.

## Review Focus

- Same invoice number with different case/whitespace must not create a duplicate within a business.
- A customer or invoice ID from another business must not be attachable or readable.
- A malformed date, amount precision, or amount outside BIGINT range must be rejected with row-level detail.
- A duplicate invoice discovered at confirmation time must not partially create invoices or overwrite an existing balance.
- Existing allocations and reversals must continue to determine outstanding balances without floating-point arithmetic.

---

### Task 1: Customer API

**Files:** Create `apps/api/src/modules/invoices/customers.schemas.ts`, `customers.service.ts`, `customers.repository.ts`, `customers.routes.ts`, route/unit/integration tests; modify API module registration.

**Interfaces:** Business-scoped list/create/update customer operations. Customer fields: `name`, optional `phone`, `email`, `externalReference`. Only workspace owners, business admins and accountants may mutate; viewers may read.

- [ ] Write tests for authorized CRUD, viewer read-only behavior, validation and cross-business isolation.
- [ ] Run the new tests and observe expected failures.
- [ ] Implement Zod schemas, service and parameterized PostgreSQL repository queries.
- [ ] Run focused tests, then full API tests.

### Task 2: Invoice API and derived balances

**Files:** Create invoice schemas/service/repository/routes and tests; modify `apps/api/src/app.ts` or module registration as needed.

**Interfaces:** Business-scoped list/create/get/update/void operations. Invoice input: invoice number, optional customer ID and customer-name snapshot, amount due minor units, currency, issue date, optional due date, payment reference and description. Do not accept paid amount, outstanding amount or status from clients. Status and paid/outstanding amounts are derived from effective allocations minus allocation reversals. Reject cross-business customer IDs and duplicate normalized invoice numbers.

- [ ] Test create/list/detail/update/void, duplicate handling, date/amount validation, cross-business isolation, and derived balances including reversals.
- [ ] Observe failing tests.
- [ ] Implement minimal service/repository/API.
- [ ] Run focused PostgreSQL tests and full API suite.

### Task 3: Invoice CSV/XLSX import

**Files:** Extend shared import contracts, API import parser/validator/repository/service/routes and tests; add invoice import fixtures.

**Interfaces:** Mapping fields `invoiceNumber`, `customerName`, `customerPhone`, `customerEmail`, `amountDue`, `issueDate`, `dueDate`, `paymentReference`, `description`. Upload uses import type `INVOICES` and `paymentAccountId = null`. Validation detects duplicates within file and existing business invoices. Confirmation is one transaction, preserves source rows and creates invoices/customers with import-row provenance. Existing M-Pesa import behavior must not regress.

- [ ] Test CSV/XLSX parse, mapping, normalization, duplicate invoice detection, row errors, same-file duplicate rows, and confirmation rollback/idempotency.
- [ ] Observe failing tests.
- [ ] Implement invoice import pipeline, reusing private storage and parser.
- [ ] Run focused tests and existing statement-import regression suite.

### Task 4: Real invoice/customer frontend

**Files:** Add customer/invoice hooks and forms, replace `useInvoices` demo source, update `InvoicesPage`, add customer management and invoice detail/edit/create UI, add frontend tests.

- [ ] Test API-backed search/status filtering, create/edit/void, customer selection and invoice import preview/confirm.
- [ ] Observe failing tests.
- [ ] Implement TanStack Query hooks and accessible UI with explicit loading/empty/error/success states.
- [ ] Remove invoice demo notice only after all visible invoice data is API-backed.
- [ ] Run frontend tests, typecheck and build.

### Task 5: B5 acceptance and documentation

- [ ] Add PostgreSQL coverage for a complete invoice-import lifecycle and tenant isolation.
- [ ] Verify imported invoices retain source row provenance and repeated import cannot duplicate invoice records.
- [ ] Run full workspace typecheck, tests with PostgreSQL, builds, Drizzle check and diff check.
- [ ] Update `docs/BETA_PROGRESS.md` and `docs/QA_TRACKER.md` with actual results and remaining boundaries.
