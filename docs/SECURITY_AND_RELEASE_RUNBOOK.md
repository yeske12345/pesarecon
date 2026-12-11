# Security, Backup and Controlled Beta Runbook

**Release class:** invited, single-instance accountant pilot only. This is not approval for a public SaaS launch.

## Current security controls

- Passwords are scrypt-hashed; opaque session tokens are stored as hashes.
- Session cookies are HttpOnly and SameSite=Lax, and are Secure when `NODE_ENV=production`.
- All state-changing API requests check Fetch Metadata and exact Origin/Host/Protocol when an Origin header is present; auth endpoints also have per-IP rate limits. Non-browser clients may omit Origin. SameSite=Lax session cookies provide a second browser CSRF layer.
- Authentication login/registration, public Bearer API and public document-request portal rate limits use atomic PostgreSQL-backed buckets shared across API instances. The in-memory auth limiter is retained only for isolated no-database unit tests. `TRUST_PROXY` is false by default; production accepts only explicit trusted proxy IP/CIDR entries, not blanket `true`.
- Workspace, business and financial queries are scoped to authenticated membership. Cross-business and cross-workspace tests cover key paths.
- Allocation and reversal writes use PostgreSQL transactions, row locks, integer minor units, idempotency keys and append-only reversal records.
- Uploads use generated storage names, private directories/files (0700/0600), file-size/row/column limits and content parsing. Storage paths are not returned to clients.
- Report responses are private/no-store; CSV formula-like values are neutralized; XLSX user values are text cells; payer phones are masked.
- Request IDs are returned and included in structured API logs. Health endpoints are `/api/v1/health` and `/api/v1/health/ready`.

## Mandatory deployment preflight

Do not deploy until all items below are checked:

- [ ] Dedicated host/project and database. Do not deploy the local Compose credentials.
- [ ] `NODE_ENV=production`; unique, high-entropy secrets where applicable; no `.env` or credential files in source control.
- [ ] TLS at the public edge and HTTPS-only access. Verify Secure session cookies in a real browser.
- [ ] Keep `TRUST_PROXY=false` unless the API is behind a reverse proxy; then configure only that proxy’s exact IP/CIDR addresses. Never use blanket `TRUST_PROXY=true` on a production API.
- [ ] Frontend and API served from the same site/origin, or a separately reviewed CSRF/CORS design. Do not weaken the exact-origin guard to make cross-origin requests work.
- [ ] Verify proxy configuration and database pool capacity for the expected API replica count. Authentication, public API and public document-request rate limits are PostgreSQL-shared.
- [ ] Persistent private upload storage mounted outside the public web root. Restrict access to the API service account. Current file handling is private local filesystem storage, not an object-storage adapter; backup and retention automation remain operator responsibilities.
- [ ] Database network access restricted to the API and approved operators. Least-privilege database credentials.
- [ ] No real pilot files in the public repository, test fixtures, browser storage or application logs.
- [ ] Confirm data-retention, client consent, processor terms, incident contact and deletion procedure with the pilot operator.
- [ ] On a fresh production database, run the private first-owner bootstrap procedure below before enabling invited-only signup. Do not reopen public signup as a workaround.
- [ ] Run the full CI workflow on the target branch. Local checks do not substitute for a remote CI result.

## Backup procedure

Use a private backup directory with restrictive permissions. Run commands from an operator shell with `DATABASE_URL` set; never put credentials in command-line arguments or logs.

```bash
umask 077
mkdir -p backups
chmod 700 backups
pg_dump --format=custom --no-owner --no-acl "$DATABASE_URL" > "backups/ujumu-$(date -u +%Y%m%dT%H%M%SZ).dump"
```

The database stores generated upload storage keys, not the file contents. Back up the configured `IMPORT_UPLOAD_DIRECTORY` separately, preserving filenames and restrictive permissions. A database-only backup is incomplete if imported originals must be retained.

For the local Compose database, first load the local Compose variables, then produce a dump from the container:

```bash
set -a
. ./.env
set +a
docker compose exec -T db pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom --no-owner --no-acl > backups/ujumu-local.dump
```

## Restore rehearsal

Restore into a new, empty database. Never test restoration over the active pilot database.

```bash
createdb "$RESTORE_DATABASE_NAME"
pg_restore --no-owner --no-acl --dbname "$RESTORE_DATABASE_URL" backups/ujumu-latest.dump
```

After restore:

1. Run `pnpm db:check` against the restored database.
2. Start the API with the restored `DATABASE_URL` and verify `/api/v1/health/ready`.
3. Sign in with a test operator and verify workspace/business scoping.
4. Verify sample or approved pilot import history and report totals.
5. Restore the matching private upload directory and verify an original file can be read by the import workflow.
6. Record backup timestamp, restore duration, row counts and any mismatch. Do not declare backups operational until this rehearsal passes.

## Local security review record (2026-11-28)

A code-level security pass was completed as part of beta hardening. It verified hashed session-token storage, scrypt password hashing, session expiry/revocation checks, HttpOnly/SameSite cookies, production Secure-cookie behavior, same-origin protection on unsafe API methods, per-route login rate limiting, tenant-scoped business queries, private import storage permissions, CSV/XLSX export neutralization, and allocation row locking/idempotency/reversal history. A regression test rejects cross-origin state-changing requests and permits same-origin and non-browser requests without Origin. Dependency review also upgraded Zod, the form resolver and the unified Vitest test runner, patched ExcelJS UUID and the legacy Drizzle Kit esbuild dependency; both `pnpm audit --prod` and full `pnpm audit` report no known vulnerabilities. Workspace tests, typechecks, production builds and the Drizzle schema check pass. This was an implementation review, not an independent third-party penetration test or a review of a deployed production environment.

## Focused local security review (2026-12-05)

- Reviewed authentication/session handling, CSRF enforcement, request logging, import storage/parsing, report exports, and representative workspace/business-scoped repository queries.
- Confirmed session tokens are generated with cryptographic randomness and persisted only as SHA-256 hashes; password verification uses scrypt and a dummy hash for unknown accounts; session expiry, account deactivation and revocation are checked on authenticated requests.
- Confirmed unsafe API methods reject cross-origin requests by Fetch Metadata and exact Origin/Host/Protocol comparison. Added a regression case for a hostile sibling subdomain (`same-site`), because SameSite cookies alone do not protect against every sibling-origin request.
- Confirmed login and registration mutations are rate-limited per IP and route. Added a regression case proving caller-supplied `X-Forwarded-For` values do not change the client IP while proxy trust is disabled.
- Hardened proxy configuration: `TRUST_PROXY` now accepts explicit comma-separated IP/CIDR entries; invalid entries are rejected, and blanket `TRUST_PROXY=true` is rejected in production. The default remains `false`. This prevents accidental trust of spoofable forwarded-IP headers when the API is directly reachable.
- Initial proxy/CSRF regression verification: the PostgreSQL-backed API suite passed **201 tests across 46 files with zero skips**. The final workspace regression later passed 202 API tests and 336 tests overall.
- Reviewed import upload controls: authenticated route, one-file/one-field multipart limits, file-size cap, sanitized display filename, generated storage key, private directory/file permissions, CSV/XLSX parsing, row/column limits and XLSX expansion bounds. Reviewed report export formula neutralization, XLSX string-cell output and private/no-store headers.
- Reviewed report/import tenant access checks and composite business-scoped foreign keys. The inspected query paths constrain child records by business ID and authenticate membership before returning data.
- **Registration policy resolved:** production signup now requires an unexpired, unrevoked, unused invitation whose email matches the registration email. The API hashes the presented token and checks the invitation record before creating the account. The browser registration form carries the invitation code from the invite link, and the authenticated invitation-acceptance step still grants workspace membership after sign-in. Development registration remains available only to support local development and demo seeding.
- Verification: production registration rejects a missing token and an email mismatch, and accepts a valid email-bound invitation. PostgreSQL integration verifies that an invitation validates before acceptance, does not validate for another email, and is no longer valid after acceptance. The API suite passed 202 tests across 46 files; the browser auth-flow test passed both scenarios. API/web typechecks, API build, web production build and `pnpm db:check` passed. Vite emitted only dependency annotation warnings from Zod; the production build completed successfully.
- Final workspace regression on 2026-12-05: **336 tests passed across 84 test files** (35 reconciliation, 16 shared, 75 web, 8 database, 202 API), with PostgreSQL-backed API integration tests enabled. All workspace typechecks, production builds and `pnpm db:check` passed. The full suite includes the new database-fixture storage-reference regression and production invitation guard tests.
- This was a focused source/configuration review with regression tests, not a full audit of every route, dynamic security scan, independent penetration test, or review of a deployed production network. Authentication login/registration, public API and public document-request limits are PostgreSQL-shared across API instances.

## First-owner bootstrap procedure (2026-12-05)

- Added `pnpm bootstrap:owner` as a private operator-only command. It never loads the repository `.env`; it requires `NODE_ENV=production`, `DATABASE_URL` from the production secret manager and the deliberate `UJUMU_BOOTSTRAP_CONFIRM=CREATE_FIRST_OWNER` flag.
- The command creates the initial user, first workspace, `OWNER` membership and `FIRST_OWNER_BOOTSTRAPPED` audit event in one database transaction. It uses the same scrypt password-hashing implementation as normal login and requires a 14-128 character password. It serializes concurrent attempts with a PostgreSQL advisory lock and refuses any database that already contains a user or workspace. It creates no public signup path or invitation bypass.
- In a real interactive terminal, the password is entered twice using a hidden, no-echo prompt. For non-interactive secret-manager workflows, two different absolute password-file paths may be supplied with `UJUMU_BOOTSTRAP_PASSWORD_FILE` and `UJUMU_BOOTSTRAP_PASSWORD_CONFIRM_FILE`. Both files must be regular non-symlinks owned by the operator and have mode `0600` or stricter; each is deleted immediately after being read. Passwords must never be passed as command-line arguments or environment variable values.
- Rehearsal on a freshly migrated disposable PostgreSQL database succeeded: one owner and workspace were created, the owner membership and audit event were present, the stored scrypt hash verified, both one-use secret files were consumed, and a second invocation was refused because the database was no longer empty. The disposable database and test credential files were removed afterward. The actual production database has not been provisioned yet, so the deployment preflight still requires running this command against that fresh production target.
- Operator invocation after the production database has been created and migrated (with `DATABASE_URL` injected securely by the host or secret manager):
  ```bash
  NODE_ENV=production UJUMU_BOOTSTRAP_CONFIRM=CREATE_FIRST_OWNER pnpm bootstrap:owner
  ```
  The command prompts for the owner details and hidden password, then exits. Never point it at the existing local development database.

## Dependency advisory remediation (2026-12-05)

- The current dependency audit identified GHSA-c6wh-w8c3-cv3g / CVE-2026-144291 in the transitive `glob@7.2.3` dependency used by the legacy ExcelJS 4.4.0 archive stack. The advisory fixes the issue in `glob@14.0.6` and describes an absolute-ignore bypass when the resolved root/cwd contains braces.
- Added a workspace override to resolve all `glob` consumers to `14.0.6`. ExcelJS's `archiver-utils` uses the retained CommonJS `glob.sync` API. The legacy `rimraf@2.7.1` callback path was patched to use `glob.glob(...).then(...)`, preserving its callback contract while using the Promise API exposed by the fixed release.
- Verified a wildcard deletion through the patched `rimraf`, an ExcelJS 4.4.0 XLSX write/read round trip, and the existing XLSX import and report-export tests.
- Added production and full dependency audit steps to GitHub Actions. A frozen-lockfile install and workflow YAML check passed locally.
- Current verification: 332 tests passed with zero skips; workspace typechecks, production builds, Drizzle migration check and `git diff --check` passed. `pnpm audit --prod` and `pnpm audit` both report no known vulnerabilities.
- This resolves the identified dependency advisory; it does not replace the independent security review or production-environment checks required by the release gates.

## Local API financial acceptance record (2026-11-28)

`pnpm e2e:financial` runs against a local API only. It creates a unique synthetic business and exercises CSV invoice/statement imports, exact-reference reconciliation, partial and split allocations, allocation ceiling enforcement, overpayment retention and exception resolution, imported reversal linking, append-only allocation reversal, invoice balance checks, audit export and business isolation. The most recent run passed 18 checks. It retains its synthetic business for inspection and must not be pointed at production or a database containing client data.

## Browser financial acceptance record (2026-12-05)

- Added `pnpm e2e:financial-browser`, a local-only browser-driven acceptance journey using a newly created synthetic client business and the existing ignored `.demo-credentials.json` demo account. The script refuses production mode and non-local API hosts.
- The browser signs in, switches to the synthetic client, accepts two partial-payment proposals, accepts an overpayment capped at the invoice balance, splits one payment across two invoices, resolves the overpayment case, links an imported reversal, reverses the affected allocation with an audit reason, and resolves the reversal-review case.
- The browser journey passed all 19 checks. Follow-up API reads verified invoice balances, both split allocations, capped overpayment, original-to-reversal link, resolved exception states and append-only allocation reversal history. It was rerun after the invite-only registration and redirect changes on 2026-12-05 and again passed all 19 checks.
- Added `UJUMU_E2E_ORIGIN` and `UJUMU_E2E_MOBILE=1` controls to the local browser financial harness. Against the actual Vite production preview, the complete financial write journey passed **19/19 at desktop (1365×900) and 19/19 at mobile (390×844)**. The smoke journey against the same production preview passed **21/21** mobile/desktop navigation, responsive layout, dialog, picker and accessibility checks with zero failures.
- All test data is synthetic and remains in the local development database for inspection. No production or real client data was used. The browser release gate is now closed; manual keyboard/focus/edge-state review and remote CI remain outstanding.

## Local restore rehearsal record (2026-11-28)

- A custom-format PostgreSQL dump was restored into a fresh temporary database with `pg_restore --exit-on-error`; restored business, invoice, transaction and reconciliation-run counts were checked against the source.
- The private upload directory was archived, extracted into a temporary restore location and compared recursively against the source. All three uploaded originals matched byte-for-byte.
- The temporary restored database, archive files and extracted copy were removed after verification. This validates the local restore procedure only; no offsite backup provider, scheduled backup job or production recovery-time objective has been configured.

## Local restore rehearsal record (2026-12-05)

- Final corrected rehearsal after desktop and mobile production-preview browser journeys: created a private temporary custom-format PostgreSQL dump (398,085 bytes) from the local Compose database, verified the archive catalogue, and restored it into a separate temporary database with `pg_restore --exit-on-error`.
- Source and restored row counts matched for users (17), workspaces (18), businesses (50), invoices (205), transactions (244), import batches (89), import rows (453), allocations (123), allocation reversals (25) and audit events (780). Both databases also contained the same two explicitly marked database-only fixture references.
- Resolved the actual API upload directory as `apps/api/var/uploads` (the API process runs with `apps/api` as its working directory). Its directory mode was `0700`; all 87 file-backed originals had mode `0600`. Archived and extracted the directory in a private temporary location; all 87 file SHA-256 checksums matched and directory/file permissions were preserved.
- **Import-storage reconciliation resolved:** the final database contained 89 import batches, with 87 real uploaded originals and two legacy database-only fixture references. The two exceptions (`s.csv` and `s2.csv`) came from `financial-operations.integration.test.ts`, which inserted completed batches directly into PostgreSQL with empty raw-row JSON and synthetic placeholder hashes; it never created original files. Their references have been changed to explicit `db-fixture://legacy-financial-operations/...` markers, with an audit event for each classification. The integration test now uses the same non-file marker for all SQL-only import fixtures. No transaction, allocation, invoice balance or original file was fabricated or deleted. All 87 genuine file-backed originals were present and restored with matching SHA-256 checksums and permissions.
- Removed the temporary restore database, dump, archive and extracted copy after verification. The restore rehearsal did not change live financial records or upload bytes; a separate, audited correction only reclassified the two database-only test-fixture storage references described above. The measured local dump/restore/verification cycle took **2 seconds** on this development machine; this is not a production recovery-time objective. No offsite backup provider or scheduled backup job has been configured.

## Password recovery

Password reset is delivered through Resend. Configure `RESEND_API_KEY`,
`PASSWORD_RESET_FROM_EMAIL` (a sender on a verified Resend domain), and
`APP_PUBLIC_URL` before enabling self-service recovery. In production,
`APP_PUBLIC_URL` must use HTTPS. The application stores only SHA-256 hashes
of 256-bit reset tokens, expires links after 30 minutes, invalidates older
links when a new one is issued, consumes each link once, and revokes all
sessions after a successful password change. Forgot-password responses do
not disclose whether an email address is registered. If mail configuration is
missing, the endpoint fails closed without looking up the supplied address.

## Migration and application rollback

Migrations are forward-only in this beta. Do not manually delete financial rows or attempt an improvised down migration.

1. Stop new writes or put the app into maintenance mode.
2. Take a fresh database and private-upload backup.
3. Apply migrations to a staging copy first; verify API readiness and the acceptance journey.
4. Deploy the application version compatible with the migrated schema.
5. If the application release fails, roll back the application only when the previous version is schema-compatible. Otherwise ship a forward corrective migration and application patch.
6. Reconcile key report totals and audit history before reopening writes.

## Monitoring and incident response

- Monitor `/api/v1/health/ready`, API 5xx rates, database connection saturation, disk space, upload-storage permissions/capacity and backup age.
- Preserve request IDs and structured logs. Do not log passwords, cookies, session tokens, raw statements, payer phone numbers or report contents.
- On suspected cross-business exposure or credential compromise: disable affected accounts, restrict access, preserve logs, stop affected writes, notify the pilot owner and follow the agreed incident process.
- On a financial integrity issue: stop allocation/reversal writes, preserve database state, inspect audit and idempotency history, and use append-only corrective actions. Never edit financial history directly to hide an incident.

## Release gates

- [x] Full unit/API/PostgreSQL test suite passes with zero skipped integration tests (336 tests across 84 files, 202 API tests).
- [x] Typecheck, build, migration consistency and diff checks pass.
- [x] Complete browser financial E2E journey passes on the actual production build at desktop (1365×900) and mobile (390×844) sizes, with 19 checks at each size; production-preview responsive/accessibility smoke passes 21 checks.
- [ ] Manual review of keyboard navigation, accessible names, focus states, narrow viewport tables/dialogs and error/loading/empty states.
- [x] Focused code/configuration security review covers auth/CSRF, session expiry/revocation, tenant isolation, upload handling, report export, logs and proxy/secrets configuration. Independent penetration testing and deployed-infrastructure review remain outside this local review.
- [x] Production registration requires a valid, unexpired, unused workspace invitation token tied to the exact email address. Missing, mismatched, expired, revoked or previously accepted invitations are rejected before account creation. Local development remains open for the local demo seed workflow.
- [x] Local database plus private-upload restore rehearsal passed; all database counts and 87 file SHA-256 checksums matched, permissions were preserved, and the local 2-second rehearsal duration was recorded. Offsite backup automation and a production recovery-time objective remain unconfigured.
- [ ] Monitoring, incident contact, data-handling terms and rollback owner are assigned.
- [ ] Remote CI passes on the release branch.
- [ ] Pilot operator signs off; invited users only; synthetic data first.

A local build or passing unit suite is not a production deployment. If any gate above is unchecked, keep the release classified as **not ready for external client data**.
