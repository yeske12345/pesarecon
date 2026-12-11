# Ujumu Beta Baseline Audit

- **Date:** 2026-11-28
- **Branch:** `beta-build`
- **Base:** `70e650a` (`feat: add Ujumu M0 foundation`)
- **Purpose:** Record the verified starting point for `BETA_BUILD_PLAN.md` before implementation.

## Baseline verification

| Check | Result | Notes |
|---|---|---|
| `pnpm -r build` | PASS | Frontend, API and packages build. Vite warns that the main JS chunk is 608.95 kB, above its 500 kB advisory threshold. |
| `pnpm -r typecheck` | PASS | All workspace packages pass. |
| `pnpm -r test` | PASS WITH SKIPS | 76 passed; 3 PostgreSQL integration tests skipped because `DATABASE_URL` is not set and no local `.env` exists. |
| `pnpm db:check` | PASS | Drizzle migration history check reports everything is fine. |
| Working tree | PRESERVED | `main` remains at the published foundation commit. `docs/BETA_BUILD_PLAN.md` remains an intentional untracked user-created plan. Work continues on `beta-build`. |

The three skipped tests are not counted as database verification. A real PostgreSQL-backed run is required in B1.

## What exists today

### Backend

- Fastify app factory, environment validation, structured logging, request IDs, central error handling, database decoration, graceful shutdown and health/readiness routes.
- API route tree currently registers **health only**.
- A substantial authentication module exists under `apps/api/src/modules/auth`: registration/login/logout/current-user handlers, password hashing, hashed session tokens, cookie helpers, auth repository/service and 44 API tests overall.
- The authentication routes are **not registered** in `apps/api/src/routes/v1/index.ts`; tests exercise the auth plugin independently. Therefore authentication is not available through the running API.
- Registration creates a user and session but does not yet create a workspace or owner membership.
- No business, payment-account, import, invoice, reconciliation, exception or reporting API modules are implemented.

### Database

- Drizzle schema and initial migration cover 18 tables: users, sessions, workspaces, workspace memberships, businesses, business memberships, payment accounts, import batches, import rows, transactions, customers, invoices, match proposals, reconciliation runs, allocations, allocation reversals, exceptions and audit events.
- Composite foreign keys protect several business-scoped relationships; positive-amount checks exist for core monetary rows.
- Aggregate allocation limits, reversal totals, and concurrency safety require service-level transactional logic and integration tests. Schema presence alone does not enforce these invariants.
- The current database integration suite contains three tests, but they were skipped in the baseline run.

### Frontend

- The React/Vite application shell and accountant-facing page structure exist for dashboard, businesses, transactions, imports, invoices, reconciliation, exceptions, reports and settings.
- Displayed financial records remain synthetic/demo data. The business creation dialog currently creates local demo state, not a persisted business.
- No login/registration UI, protected routes, session-aware API client, or end-to-end workflow is present.
- Feature hooks/pages exist, but they do not establish a complete API-backed workflow.

### Development and quality infrastructure

- pnpm workspace, TypeScript, Vitest, React Testing Library, Drizzle migration tooling and `.env.example` exist.
- No GitHub Actions workflow is present.
- `tests/fixtures/` contains only `.gitkeep`; no reusable synthetic statement/invoice datasets or seed/reset workflow exists.
- Docker and Docker Compose are installed on the development machine. No local PostgreSQL readiness utility or configured `DATABASE_URL` was found in the baseline shell.
- No `.env` or `.env.test` file was present. No secrets were inspected or copied.

## Gaps and implementation implications

| Priority | Finding | Planned response |
|---|---|---|
| B1 blocker | PostgreSQL integration tests are skipped by default; no repeatable CI database service | Add CI with a PostgreSQL service, migrations and full integration test execution; provide a local Compose database workflow. |
| B1 blocker | No CI workflow | Add automated install, migration, build, typecheck, tests and migration consistency checks. |
| B1 | No deterministic synthetic test fixtures or documented test database reset workflow | Add a safe synthetic fixture and test database setup/reset workflow without touching developer data. |
| B2 blocker | Auth handlers exist but are not mounted | Wire routes, add route-level app tests, create workspace/owner membership during registration, and complete CSRF/rate-limit/security requirements before claiming auth complete. |
| B2 | Frontend has no identity flow or protected routing | Add session-aware API client and login/registration/protected routes after backend contract is stable. |
| B3 | No business/payment-account backend workflows or enforced membership service | Implement service/repository/routes with workspace and business isolation tests. |
| B4-B9 | Imports, invoice management, reconciliation, allocations, exceptions, reporting and API-backed UI are not complete | Implement in the beta plan's order. |
| B10 | No E2E suite, backup/restore rehearsal or deployment runbook | Release gate remains unmet until verified. |
| Quality | Main web bundle exceeds Vite's advisory 500 kB threshold | Defer code splitting until API-backed workflows make bundle boundaries clearer; not a beta blocker today. |

## Decisions and constraints

1. Keep the existing modular monolith and dependency stack. No new external infrastructure beyond PostgreSQL for B1.
2. Do not treat authentication unit tests as proof that auth routes are reachable from the app.
3. Do not expose real client statements or financial data in the public GitHub repository. Continue using synthetic data only.
4. Do not implement live Daraja, PDF/OCR, bank reconciliation or AI matching in this beta.
5. `main` and the separate `backend-foundation` worktree remain untouched. No push, merge or deployment is authorised by this audit.

## B0 outcome

**B0 audit complete.** The existing foundation is buildable and type-safe, but the product workflows are largely absent. Authentication is partially implemented but disconnected. B1 is the next milestone; B2 must finish and safely expose the existing auth foundation before business workflows are built.

## B1 implementation update

B1 development/test foundation work has now been added on `beta-build`:

- `compose.yaml` provides a local PostgreSQL 16 service with a named persistent volume and health check.
- Root scripts `pnpm db:up` and `pnpm db:down` start and stop the local database without deleting its data.
- `.env.example` documents development-only Compose credentials and the matching database URL.
- `.github/workflows/ci.yml` defines install, clean PostgreSQL migration, workspace build, typecheck, complete test suite and Drizzle migration check on pull requests and pushes to `main`/`beta-build`.
- Synthetic statement and invoice CSV fixtures were added. The fixture guide specifies transaction-rollback isolation for integration tests instead of truncating a developer database.

### B1 local verification

- Compose configuration parsed successfully and `docker compose config --quiet` passed.
- GitHub Actions YAML parsed successfully with PyYAML.
- A fresh PostgreSQL database (`ujumu_ci_test`) was created inside the local Compose service and the initial migration applied successfully.
- `pnpm -r build`: PASS (same Vite chunk-size advisory warning remains).
- `pnpm -r typecheck`: PASS.
- `DATABASE_URL=... pnpm -r test`: PASS, 79 tests across 20 files, 0 skipped (API 44, database 6, shared 16, reconciliation 2, web 11).
- `pnpm db:check`: PASS.
- CSV fixture shape checks: PASS.

The GitHub Actions workflow has not yet run on GitHub because this branch has not been pushed. Local execution verified the same build, typecheck, migration and test commands. No push or merge was performed.

## B2 implementation update

B2 identity, sessions and workspace is implemented on `beta-build`:

- Registered the existing authentication routes in the real `/api/v1` route tree and retained injectable services for isolated tests.
- Registration, login, logout, current-user lookup, scrypt password hashing, hashed opaque session tokens, expiry checks and revocation are wired to PostgreSQL.
- Session cookies are HttpOnly, SameSite=Lax, scoped to `/`, and Secure in production.
- Auth mutations reject cross-site Fetch Metadata and mismatched Origin/Host/Protocol requests. Requests without Origin remain usable by non-browser clients; browser cookie requests are same-origin.
- Registration/login/logout are rate-limited to 10 requests per IP per route per 15-minute window, with `Retry-After` on 429. The database-backed API runtime uses PostgreSQL-shared buckets across instances; an in-memory hook is retained only for isolated no-database tests.
- Credential failures use the same generic invalid-email-or-password response.
- Workspace create/list/detail endpoints require an authenticated session. Creation atomically inserts the workspace and OWNER membership. Lists and detail lookups are scoped to the requesting user's membership; non-members receive 404 rather than learning that a workspace exists.
- Frontend now has a session-aware API client, registration/login pages, protected routes, workspace setup, and sign-out. Vite proxies `/api` to the local Fastify API during development.
- Added browser-flow tests plus PostgreSQL integration tests for password/session persistence, session revocation, workspace owner membership, member-scoped reads and transaction rollback.

### B2 local verification

- `pnpm -r build`: PASS.
- `pnpm -r typecheck`: PASS.
- Full workspace suite against PostgreSQL 16: 91 tests passed, 0 skipped (API 54, web 12, database 6, shared 16, reconciliation 2).
- `pnpm db:check`: PASS.
- `git diff --check`: PASS.

No GitHub push, merge or deployment was performed. The workflow remains locally validated only until the branch is pushed.
