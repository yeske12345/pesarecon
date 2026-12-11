# Band 4: Client Collaboration & Integrations

**Branch:** beta-build
**Status:** Partially implemented in the local development build. Not production released.
**Scope:** Canonical feature areas #9, #10, #11, #26, #31 and #33.

## Delivery status

| Phase | Status | Delivered |
|---|---|---|
| 1. Client collaboration and accounting exports | **Implemented in development** | Secure upload-only document requests, accountant management page, standalone mobile portal, scoped file retrieval, CSV export profiles, preview, counts and audit |
| 2. Notifications and WhatsApp | **Partially implemented in development** | Preferences, Meta transport/status webhook and best-effort event dispatch for reconciliation completed, aggregate exception created, exception assigned and document request created |
| 3. Public API and webhooks | **Implemented in development, API-first** | Hashed/revocable API keys, a separate read-only Bearer API, scoped data endpoints, encrypted webhook secrets, URL/SSRF validation, event outbox, endpoint fan-out, leased retry worker and signed deliveries |
| 4. Direct accounting connections | **OAuth connection management implemented in development; financial sync deferred** | Provider-specific OAuth for QuickBooks, Xero, Sage and Zoho; encrypted access/refresh token vault; Xero organisation selection; token refresh; read-only connection health checks; Settings UI. No invoice/expense/payment push or pull is enabled. |

The phase labels describe code in this unreleased working tree, not a production release.

## Phase 1 — Client collaboration portal and accounting exports

### Secure document requests

Implemented:
- Business-scoped document requests with optional customer, period, due date, category, description, allowed file types, per-file size limit, total upload count, expiry and lifecycle.
- 32-byte cryptographically random URL-safe tokens. Only SHA-256 token hashes are stored; raw tokens are returned once when creating or rotating a link.
- Public GET and POST routes reveal/accept information for that specific request only. They do not expose invoices, balances, reconciliation data, other requests, customer lists or other business records.
- PostgreSQL-backed per-IP fixed-window throttles shared across API instances; generic invalid/expired-token response; public responses use no-store, no-referrer and nosniff headers.
- File extension, declared MIME, magic-byte, filename, global size and request-specific size validation. Files are stored with a random opaque storage name in a private directory (0700 directory, 0600 file). Database writes use request-scoped rows and transactional upload-count checks; orphaned files are removed if the metadata insert fails.
- File hash and storage keys are not part of public or ordinary API file DTOs. Staff retrieval is authenticated and business/request scoped.
- Uploads are evidence only. They do not import statements, reconcile, allocate payments or post financial records.
- UI routes: authenticated /documents workspace and standalone /portal/:token outside the authenticated shell.

Known limitations:
- The public upload limit now uses a PostgreSQL-backed shared limiter. The auth login/registration limiter remains in-process and still constrains multi-instance deployment unless moved to shared storage.
- Private storage uses the configured local upload directory. Production needs a durable private volume or private object-store adapter, backup policy and retention/cleanup process.
- The current public portal is an upload-only request page, not a full logged-in client workspace or a general period dashboard.
- The portal currently displays the request's business/customer display names and request metadata, not other client financial data.

### Accounting export profiles

Implemented:
- Business-scoped CSV profiles for QuickBooks Online, Xero, Sage and Zoho Books.
- Entities: recorded expenses, invoices and payment/allocation evidence.
- Preview counts, sample rows, date filtering, profile/column descriptions, audit event on export and download UI inside Reports.
- Amounts are formatted from integer minor units. Source references and KES currency are preserved. CSV cells are escaped and guarded against spreadsheet formula injection.
- Exports never mark records as synchronised.

Known limitations:
- These are review/reference CSVs, not provider-certified import templates and not live synchronisation.
- Ujumu does not store invoice line items or tax structures, so none are fabricated.
- Payment data is allocation-grain. A transaction's total can appear on more than one allocation row; downstream users must use allocation/net-allocation columns rather than sum the repeated transaction total.
- Provider-specific import validation against actual customer accounting subscriptions remains to be done.

## Phase 2 — Notification preferences and WhatsApp

Implemented foundation:
- Business-scoped notification preference and delivery tables, plus authenticated preference and delivery-history API routes.
- Supported event types in the preference model: reconciliation completed, exception created/assigned, document request created and document request overdue.
- Kenyan mobile number normalisation, explicit consent timestamp, required template name/language and server-only Meta credentials.
- WHATSAPP_DRY_RUN defaults to true; the transport is not constructed while dry-run is active or required credentials are missing.
- Meta WhatsApp Cloud API template transport; 2xx API acceptance is recorded as ACCEPTED, never as delivered.
- Meta status webhook verification uses x-hub-signature-256 HMAC-SHA256 and timing-safe comparison. Status updates map to sent/delivered/read/failed.
- The configured Graph API default is v27.0. Verify provider version and supported template requirements again before production activation.

Implemented during Band 4 execution:
- Reconciliation completion, aggregate unmatched-exception creation, exception assignment and document-request creation call the notification dispatcher. Provider/ledger failures are caught and do not fail the underlying business action.
- The independent overdue-document worker claims due requests using database leases, bounded attempts and a notified marker, then dispatches `DOCUMENT_REQUEST_OVERDUE` notification preferences and the `document_request.overdue` webhook.
- Meta status callbacks remain signed and timing-safe; accepted/sent/delivered/read/failed statuses remain distinct.

Not completed:
- No WhatsApp credentials or approved templates are configured in this development environment. Dry-run remains enabled by default; no real message was sent.
- Email has no configured sender provider; email preference entries are recorded as not configured/skipped, not sent.
- Production needs provider webhook subscription/verification setup, approved templates, consent evidence policy and delivery monitoring. Overdue WhatsApp delivery remains at-least-once if a process crashes after provider acceptance but before its notified marker commits.

Required WhatsApp environment variables:
- WHATSAPP_CLOUD_ENABLED
- WHATSAPP_ACCESS_TOKEN (server-side only)
- WHATSAPP_PHONE_NUMBER_ID
- WHATSAPP_APP_SECRET
- WHATSAPP_VERIFY_TOKEN
- WHATSAPP_GRAPH_API_VERSION (defaults to v27.0)
- WHATSAPP_DRY_RUN (defaults to true; do not turn off until reviewed and credentials/templates/consent are in place)

## Phase 3 — Public REST API and signed webhooks

**Implemented in the local development build; not production released.**

### API keys and public REST API

- API-key create/list/revoke routes are under authenticated `/api/v1/businesses/:businessId/api-keys`.
- Creation returns a `uj_live_` random secret once. Only SHA-256 is stored; list views expose metadata, not the secret.
- Keys have explicit workspace/business allow-lists, supported scopes, optional expiry (maximum two years), revocation and last-used tracking.
- Key management requires workspace OWNER/ADMIN or business BUSINESS_ADMIN/ACCOUNTANT membership for each permitted business.
- A separate `/public/v1` plugin authenticates Bearer API keys only. It is mounted outside cookie/session-authenticated routes and does not provide access to the management/session API.
- Read-only resources: business, customers, invoices, transactions and expenses. DTOs are selected server-side and paginated with a maximum page size of 100.
- The per-key public API limiter now uses atomic PostgreSQL-backed buckets shared across API instances, with bounded counter growth and bounded expiry cleanup.
- Scopes include `businesses:read`, `customers:read`, `invoices:read`, `transactions:read`, `expenses:read` and `reports:read`. A reports endpoint is not yet exposed.

### Webhooks

- Business managers can create/list/enable/disable/delete endpoint registrations through authenticated `/api/v1/businesses/:businessId/webhook-endpoints` routes.
- Each endpoint gets a random signing secret shown once and stored as an AES-256-GCM envelope using `DATA_ENCRYPTION_KEY`.
- URL validation requires public HTTPS, rejects user info/query/fragment, non-standard ports, IP literals, reserved hosts and DNS answers containing private, loopback, link-local, multicast or reserved addresses. The sender resolves again before delivery and pins the HTTPS connection to a validated public address; redirects are not followed.
- The outbox stores a deduplicated event and fans out delivery rows to active subscribed endpoints in one transaction.
- Dedicated command: `pnpm --filter @ujumu/api webhooks:worker`. It is not started by the API server. The worker leases rows with `FOR UPDATE SKIP LOCKED`, reclaims expired leases, signs the exact JSON body with HMAC-SHA256 and applies bounded exponential retries.
- Delivery headers include `X-Ujumu-Event`, `X-Ujumu-Delivery`, `X-Ujumu-Event-Id`, `X-Ujumu-Timestamp` and `X-Ujumu-Signature` (`sha256=` prefix). Consumers should verify the signature over `<timestamp>.<raw request body>` and use delivery/event IDs for idempotency.
- Delivery is at-least-once: a crash after the remote endpoint accepts a request but before Ujumu records success can produce a retry. Consumer idempotency is required.
- Events currently wired: `reconciliation.completed`, aggregate `exception.created` for unmatched reconciliation results, `exception.assigned`, `document_request.created`, and `document_request.overdue` from the independent overdue-document worker.

Reliability/security boundaries:
- Source mutation and outbox insertion now share the same SQL transaction for reconciliation completion (including aggregate unmatched-exception event), exception assignment and document-request creation. Integration tests force a post-outbox failure and prove the source row and event roll back together. Other business mutation paths must not be assumed to be transactionally coupled unless they are wired similarly.
- Authentication login/registration, public API and public document-request portal limits are PostgreSQL-shared; no process-local limiter is used by the normal database-backed API runtime.
- Local HTTP webhook destinations are disabled by default and can be enabled only for local development with `WEBHOOK_ALLOW_LOCALHOST=true`; production requires HTTPS.
- Set a dedicated 32-byte hex `DATA_ENCRYPTION_KEY` and keep it stable/backup-protected. Rotating it requires a reviewed re-encryption migration/process; do not simply replace the key while encrypted endpoint secrets exist.
- This phase has API routes and automated tests, but no API key or webhook management screens in the web UI yet.

## Phase 3 tests

- Public API tests cover Bearer-only authentication, cookie rejection, tenant allow-list, insufficient scope, expired/revoked keys and page-size bounds.
- Webhook tests cover AES-GCM tamper detection, private/reserved DNS targets, URL policy, HMAC input sensitivity, event dedupe/fan-out, retry backoff and terminal failure.
- Integration tests use the local development PostgreSQL database and synthetic businesses. They do not contact external webhook destinations.

## Phase 4 — Direct accounting connections

**Provider OAuth connection and health-check foundation implemented in development. Financial record synchronisation is not implemented and remains disabled.**

### Delivered

- Authenticated, business-scoped connect/list/test/refresh/disconnect routes for QuickBooks Online, Xero, Sage Accounting and Zoho Books.
- One-use 256-bit OAuth state values are persisted as SHA-256 hashes, expire after ten minutes, and are consumed once. Callback state binds the OAuth exchange to the initiating business, workspace, provider, creator and exact redirect URI.
- Access and refresh tokens are encrypted using AES-256-GCM and `DATA_ENCRYPTION_KEY`. Tokens are never returned by the API or sent to the browser. Refresh-token rotation is persisted.
- QuickBooks company/realm identifier is bound to the connection and sandbox/production API base is stored. QuickBooks exposes its accounting OAuth scope as a combined accounting permission; Ujumu currently makes no write calls.
- Xero requests granular read-only transactions/contacts scopes plus identity/offline access. Zoho requests read-only Books scopes. Sage's available Accounting API scope is `full_access`; Ujumu currently makes no write calls.
- Xero connections retrieve the organisation list and allow an authorised user to select the tenant. Tenant selection is validated against the list returned for that OAuth connection.
- Sage stores the provider resource owner identifier and checks the business API connection.
- Zoho validates the Accounts data-centre host, uses the provider-returned API domain after the OAuth exchange, and discovers the selected Books organisation.
- A read-only “Test connection” action checks that the saved token is still accepted and that the selected external tenant/organisation remains accessible. Expiring credentials are refreshed before the probe when a refresh token is available.
- Settings includes connection status, tenant selection (Xero), test, refresh and disconnect controls alongside API key and webhook management.

### Provider setup

Each provider application must be registered by the Ujumu operator. Set the client ID and secret server-side only. Register the exact callback URL shown below in the provider developer console:

`{API_PUBLIC_URL}/api/v1/integrations/callback`

Set `INTEGRATION_REDIRECT_URI` to the same exact value where the provider requires a fixed redirect URI. In production it must use HTTPS. Also configure `DATA_ENCRYPTION_KEY` as a dedicated, stable 32-byte hexadecimal key. Back it up securely; changing it without re-encrypting stored tokens and webhook secrets makes them unreadable.

Environment variables:
- `QUICKBOOKS_CLIENT_ID`, `QUICKBOOKS_CLIENT_SECRET`, `QUICKBOOKS_ENVIRONMENT` (`sandbox` or `production`; default `sandbox`)
- `XERO_CLIENT_ID`, `XERO_CLIENT_SECRET`
- `SAGE_CLIENT_ID`, `SAGE_CLIENT_SECRET`
- `ZOHO_CLIENT_ID`, `ZOHO_CLIENT_SECRET`
- `INTEGRATION_REDIRECT_URI`
- `DATA_ENCRYPTION_KEY`

### Explicitly not implemented

- No invoices, expenses, customers or payments are created, updated or imported in a provider.
- No sync worker, conflict resolution, account-code/category mapping, contact-matching workflow, provider write permission activation or external-record retry queue is enabled.
- Existing CSV exports remain the data hand-off mechanism. Provider OAuth currently stores authorisation and verifies connectivity only; the UI explicitly states that no external accounting records are changed.
- The local environment has no real provider credentials configured. Provider authorization screens and real token exchange were not completed against live/sandbox accounts. Provider adapter tests use mocked HTTP responses. Do not show a connection as active until the real provider callback and connection test succeed.
- Before enabling any financial sync, implement explicit customer/contact matching, revenue and expense account mapping, currency/tax policy (Ujumu currently stores KES totals but no invoice line items or tax breakdown), provider-specific idempotency, dry-run previews, push audit history and reconciliation of provider responses. Do not infer tax or fabricate line items.

## Migrations and local validation

- 0024_jittery_mesmero.sql: new Band 4 collaboration/integration schema; applied to local pesarecon_dev.
- 0025_bent_millenium_guard.sql: composite API-key/OAuth tenant constraints; generated, inspected and applied to local pesarecon_dev.
- 0026_swift_kinsey_walden.sql: provider metadata and overdue-notification marker; applied to local pesarecon_dev.
- 0027_sleepy_black_widow.sql: overdue notification lease and bounded retry counter; applied to local pesarecon_dev.
- 0032_classy_ser_duncan.sql: PostgreSQL-backed shared fixed-window rate-limit buckets for authentication, public API and public document-request endpoints; applied and exercised by local PostgreSQL integration tests.
- 0033_redundant_james_howlett.sql: recurring invoice templates and invoice occurrence idempotency; applied to the local development database. Draft generation and issue are audited and covered by PostgreSQL integration tests.
- Existing migrations 0001–0024 were not edited; migration 0025 is the new composite-FK hardening migration.
- Drizzle schema check passed after migrations 0025–0027. The Band 4 migration sequence 0024–0027 was applied locally at that stage. Later period-guard and shared rate-limit migrations have since extended the schema; the current latest migration is 0032_classy_ser_duncan.sql.
- Rollback has not been executed. For applied migrations, use a reviewed forward migration to remove or alter new tables/constraints. Do not edit an applied migration or delete customer evidence as a rollback shortcut.

## Worker commands and production requirements

Document-request uploads and exception evidence now use apps/api/src/lib/private-file-storage.ts, tested for permissions, traversal, symlinks and collision-safe writes. Production durable storage, lifecycle retention and backups are still operator/platform work.

The local worker commands are `pnpm --filter @ujumu/api webhooks:worker`, `pnpm --filter @ujumu/api documents:overdue-worker` and `pnpm --filter @ujumu/api reconciliation:schedules:worker`. The reconciliation worker polls and claims due schedules using the PostgreSQL lease/lock repository, recovers stale runs and executes each scheduled occurrence once. It is not configured as a deployed production service yet. Both require `DATABASE_URL` and `DATA_ENCRYPTION_KEY`; neither production worker process was started.

Before production release, complete durable private file storage and retention/backup controls; review remaining event-producing mutations for transactionally coupled outbox coverage; deploy and supervise workers; complete provider sandbox certification, explicit customer/account/tax mapping and financial sync previews/conflict resolution, observability, load tests and an independent security review. Settings includes API-key, webhook and OAuth connection controls; financial sync screens remain out of scope until the safe mapping model is built.
