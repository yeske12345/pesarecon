# Security, Backup and Controlled Beta Runbook

**Release class:** invited, single-instance accountant pilot only. This is not approval for a public SaaS launch.

## Current security controls

- Passwords are scrypt-hashed; opaque session tokens are stored as hashes.
- Session cookies are HttpOnly and SameSite=Lax, and are Secure when `NODE_ENV=production`.
- All state-changing API requests check Fetch Metadata and exact Origin/Host/Protocol when an Origin header is present; auth endpoints also have per-IP rate limits. Non-browser clients may omit Origin. SameSite=Lax session cookies provide a second browser CSRF layer.
- The auth rate limiter is in-process. Run one API instance only until a shared limiter/store is implemented.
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
- [ ] Frontend and API served from the same site/origin, or a separately reviewed CSRF/CORS design. Do not weaken the exact-origin guard to make cross-origin requests work.
- [ ] One API instance only while the rate limiter is in-process.
- [ ] Persistent private upload storage mounted outside the public web root. Restrict access to the API service account.
- [ ] Database network access restricted to the API and approved operators. Least-privilege database credentials.
- [ ] No real pilot files in the public repository, test fixtures, browser storage or application logs.
- [ ] Confirm data-retention, client consent, processor terms, incident contact and deletion procedure with the pilot operator.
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

## Local API financial acceptance record (2026-11-28)

`pnpm e2e:financial` runs against a local API only. It creates a unique synthetic business and exercises CSV invoice/statement imports, exact-reference reconciliation, partial and split allocations, allocation ceiling enforcement, overpayment retention and exception resolution, imported reversal linking, append-only allocation reversal, invoice balance checks, audit export and business isolation. The most recent run passed 18 checks. It retains its synthetic business for inspection and must not be pointed at production or a database containing client data.

## Local restore rehearsal record (2026-11-28)

- A custom-format PostgreSQL dump was restored into a fresh temporary database with `pg_restore --exit-on-error`; restored business, invoice, transaction and reconciliation-run counts were checked against the source.
- The private upload directory was archived, extracted into a temporary restore location and compared recursively against the source. All three uploaded originals matched byte-for-byte.
- The temporary restored database, archive files and extracted copy were removed after verification. This validates the local restore procedure only; no offsite backup provider, scheduled backup job or production recovery-time objective has been configured.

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

- [ ] Full unit/API/PostgreSQL test suite passes with zero skipped integration tests.
- [ ] Typecheck, build, migration consistency and diff checks pass.
- [ ] Complete browser E2E acceptance journey passes on the actual release build and supported browser sizes.
- [ ] Manual review of keyboard navigation, accessible names, focus states, narrow viewport tables/dialogs and error/loading/empty states.
- [ ] Security review covers auth/CSRF, session expiry/revocation, tenant isolation, upload handling, report export, logs and production secrets.
- [ ] Backup plus private-upload restore rehearsal passes and recovery time is recorded.
- [ ] Monitoring, incident contact, data-handling terms and rollback owner are assigned.
- [ ] Remote CI passes on the release branch.
- [ ] Pilot operator signs off; invited users only; synthetic data first.

A local build or passing unit suite is not a production deployment. If any gate above is unchecked, keep the release classified as **not ready for external client data**.
