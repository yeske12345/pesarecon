# API Modules

Backend features are organised as modules inside the modular monolith.

## Boundary rules

1. **Routes** (`*.routes.ts`) own HTTP concerns only: path, params/query/body
   validation, status codes and response shaping.
2. **Services** (`*.service.ts`) own business logic. They must not depend on
   Fastify request or reply objects.
3. **Repositories** (`*.repository.ts`) own Drizzle queries. They must receive
   an explicit `businessId` for business-scoped data and must not be called
   directly from route handlers when business rules are involved.
4. **Database access stays out of route handlers.** A route calls a service; the
   service calls repositories or the reconciliation package.
5. **Module privacy.** Another module must not import a module's private
   repository or internal files. Expose a small service interface instead.
6. **Business isolation.** Never trust a `businessId` supplied by the browser
   without verifying the authenticated user's workspace/business membership.

## Implemented modules

`health`, `auth`, `workspaces`, `businesses`, `imports`, `invoices` (customers
and invoice imports), `reconciliation`, `financial-operations`, `exceptions`,
`ledger` and `reports` are implemented. Audit events are written by the owning
business modules and exported through the reports module.

Business-facing repositories verify workspace or business membership before
returning records. Financial operations use integer minor units, transaction
locks, idempotency keys and append-only reversal/audit records. Report exports
are read-only, business-scoped and generated on demand.
