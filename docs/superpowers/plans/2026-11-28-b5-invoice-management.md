# B5.2 Invoice Management

**Goal:** Provide business-scoped invoice CRUD, derived balances/status, void controls and payment history.

**Specification:** `docs/BETA_BUILD_PLAN.md` (B5), `docs/PRODUCT_SPEC.md`, `docs/ARCHITECTURE.md`, and `docs/DATABASE_DESIGN.docx`.

**Constraints:** Money remains integer minor units. Clients never submit paid/outstanding totals or derived statuses. Invoice numbers and non-empty payment references are unique per business. Customer IDs must belong to the same business and must not be archived. Invoice status is computed from effective allocations after reversals; `VOID` overrides derived payment status. Never allow voiding an invoice with effective allocations. No automatic payment allocation in B5.

## Task 1: Invoice API and persistence

- Implement invoice create/list/detail/update/void service, repository, schemas and routes.
- Enforce business/workspace isolation and writer roles.
- Derive `paidMinor`, `outstandingMinor`, and `OPEN`/`PARTIALLY_PAID`/`PAID` status from allocations less reversals.
- Return allocation/payment history with transaction receipt, date, allocated amount, reversed amount and effective amount.
- Disallow edits to customer, invoice number, currency, issue date or amount once allocations exist; permit safe descriptive/due-date edits.
- Permit void only when no effective allocation exists.
- Add unique invoice-number and partial unique payment-reference indexes if not already present.
- Add API and PostgreSQL integration tests for business isolation, duplicate references, balance calculations, reversals, update restrictions and void restrictions.

**Expected files:** new `apps/api/src/modules/invoices/invoices.{service,repository,routes,schemas}.ts`, tests, `apps/api/src/app.ts`, `apps/api/src/routes/v1/index.ts`, and invoice schema/migration files.

## Task 2: Invoice UI

- Replace synthetic `InvoicesPage` data with API-backed invoice list/search/status filters.
- Add create/edit invoice forms, void action, detail view and payment-history display.
- Show amount due, paid, outstanding and server-derived status.
- Add loading/empty/error states and viewer read-only behavior.
- Add page, hook, form and navigation tests.

**Expected files:** `apps/web/src/features/invoices/**`, router/sidebar and tests.

## Verification

Run invoice API tests with local PostgreSQL, invoice web tests, workspace typecheck/build, Drizzle check and `git diff --check`. Do not commit or push without explicit authorization.
