# B5.1 Customer Management

**Goal:** Give accountants a real, business-scoped customer directory with create, edit, search, archive and restore operations.

**Specification:** `docs/BETA_BUILD_PLAN.md` (B5), `docs/PRODUCT_SPEC.md`, `docs/ARCHITECTURE.md`, and `docs/DATABASE_DESIGN.docx`.

**Constraints:** Keep the existing Fastify/Drizzle/React architecture. All queries and mutations must be scoped by business and authenticated membership. Archived customers remain attached to historical invoices and cannot be selected for new invoices. Never delete a customer row. No external CRM integration.

## Task 1: Customer API lifecycle

- Add nullable `archived_at` to the customer table and generate a migration.
- Extend customer records and repository queries to expose archive state.
- Add business-scoped search, include-archived filtering, archive and restore operations.
- Enforce write roles (`OWNER`, `BUSINESS_ADMIN`, `ACCOUNTANT`) and allow read-only listing for `VIEWER`.
- Add route schemas and API routes for archive/restore.
- Add route and PostgreSQL integration tests for workspace/business isolation, viewer denial, archive/restore, and archived-customer retention.

**Expected files:** `packages/database/src/schema/customers.ts`, migration files, `apps/api/src/modules/invoices/customers.{service,repository,routes,schemas}.ts`, corresponding tests, and `apps/api/src/app.ts` only if injection changes are needed.

## Task 2: Customer directory UI

- Add `CustomersPage`, query/mutation hooks, create/edit dialogs and archive/restore actions.
- Add a Customers route and sidebar navigation item.
- Support search and an Include archived toggle.
- Respect viewer read-only access.
- Add page, hook, form and navigation tests.

**Expected files:** `apps/web/src/features/customers/**`, `apps/web/src/app/router.tsx`, sidebar/navigation components and tests.

## Verification

Run customer API tests with local PostgreSQL, customer web tests, workspace typecheck/build, Drizzle check and `git diff --check`. Do not commit or push; repository `AGENTS.md` requires explicit user authorization for commits.
