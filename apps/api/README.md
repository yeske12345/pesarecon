# Ujumu API

Fastify + TypeScript application for the Ujumu modular monolith.

## Responsibilities

- HTTP transport, request validation and response shaping.
- Environment configuration validation.
- Structured logging and request IDs.
- Centralised error handling.
- Health and readiness endpoints.
- Module registration under the versioned `/api/v1` prefix.
- Graceful shutdown.

Business logic and database queries do not belong in route handlers. See
`src/modules/README.md`.

## Layout

```text
src/
├── app.ts                 Fastify app factory
├── server.ts              Process entry point and graceful shutdown
├── config/                Environment, logging and app metadata
├── lib/                   Request IDs, validation and shutdown helpers
├── modules/               Feature modules (health is implemented)
├── plugins/               Database decoration and error handling
├── routes/v1/             Versioned route tree
└── types/                 Fastify type augmentation
```

## Commands

From the repository root (once workspace integration is complete):

```bash
pnpm --filter @ujumu/api dev
pnpm --filter @ujumu/api build
pnpm --filter @ujumu/api start
pnpm --filter @ujumu/api typecheck
pnpm --filter @ujumu/api test
pnpm --filter @ujumu/api webhooks:worker
pnpm --filter @ujumu/api documents:overdue-worker
```

The `dev` script builds workspace dependencies first, then runs `tsx watch`.

## Environment

Required in production:

- `DATABASE_URL` — PostgreSQL connection string.

Optional:

- `NODE_ENV` (`development`, `test`, `production`; default `development`)
- `APP_NAME` (default `Ujumu`)
- `APP_VERSION` (default `0.1.0`)
- `HOST` (default `0.0.0.0`)
- `PORT` (default `4000`)
- `LOG_LEVEL` (default `info`)
- `TRUST_PROXY` (default `false`; set to an explicit comma-separated list of trusted proxy IPs/CIDRs when behind a reverse proxy. Do not use `true` in production.)
- `REQUEST_BODY_LIMIT_BYTES` (default `12582912`)
- `SHUTDOWN_TIMEOUT_MS` (default `10000`)
- `DATABASE_POOL_MAX` (default `10`)
- `DATABASE_CONNECT_TIMEOUT_MS` (default `5000`)
- `DATABASE_IDLE_TIMEOUT_SECONDS` (default `30`)
- `DATA_ENCRYPTION_KEY` (optional 32-byte hex key; required for webhook endpoint creation, OAuth connections and both workers)
- `PUBLIC_API_RATE_LIMIT_PER_MINUTE` (default `120`, per API key and per API process)
- `WEBHOOK_MAX_ATTEMPTS` (default `8`)
- `WEBHOOK_TIMEOUT_MS` (default `10000`)
- `WEBHOOK_ALLOW_LOCALHOST` (default `false`; development-only local endpoint support)
- `INTEGRATION_REDIRECT_URI` (exact OAuth callback URI registered at the accounting provider)
- `QUICKBOOKS_CLIENT_ID`, `QUICKBOOKS_CLIENT_SECRET`, `QUICKBOOKS_ENVIRONMENT` (`sandbox` default or `production`)
- `XERO_CLIENT_ID`, `XERO_CLIENT_SECRET`
- `SAGE_CLIENT_ID`, `SAGE_CLIENT_SECRET`
- `ZOHO_CLIENT_ID`, `ZOHO_CLIENT_SECRET`

`.env` files are loaded without a runtime dependency. Existing process
variables win. Never commit real credentials.

## Endpoints

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/v1/health` | Liveness |
| GET | `/api/v1/health/ready` | Readiness, including a database check |

### Receivables endpoints

All routes require an authenticated workspace member. Business-scoped routes enforce the selected client business; promise writes require OWNER/ADMIN or BUSINESS_ADMIN/ACCOUNTANT.

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/v1/businesses/:businessId/invoices/:invoiceId/pdf` | Download the branded invoice PDF |
| GET | `/api/v1/businesses/:businessId/invoices/:invoiceId/reminder` | Server-generated reminder message and `wa.me` link data |
| GET | `/api/v1/businesses/:businessId/customers/:customerId/statement?from&to` | Customer statement DTO with opening/period/closing balances |
| GET | `/api/v1/businesses/:businessId/customers/:customerId/statement/export?format=csv\|pdf&from&to` | Statement CSV or PDF download |
| GET | `/api/v1/businesses/:businessId/receivables/ageing?asOf` | Server-side ageing buckets, customer exposure and invoice detail |
| GET | `/api/v1/businesses/:businessId/receivables/payment-promises?status&customerId&overdueOnly` | Business-scoped promise list |
| GET | `/api/v1/businesses/:businessId/customers/:customerId/payment-promises?status` | Customer promise list |
| POST | `/api/v1/businesses/:businessId/customers/:customerId/payment-promises` | Record a manual promise |
| PATCH | `/api/v1/businesses/:businessId/customers/:customerId/payment-promises/:promiseId` | Update an OPEN promise or transition it to KEPT/BROKEN/CANCELLED |

Promises are credit-control notes only: they never create allocations, change invoice balances or move themselves between statuses. Statement and ageing amounts are derived from non-void invoices, allocations and allocation reversals.

Success responses use `{ "data": ... }`. Errors use:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "The request is invalid.",
    "details": [{ "path": "count", "message": "Number must be greater than or equal to 1", "code": "too_small" }],
    "requestId": "11111111-1111-4111-8111-111111111111"
  }
}
```


### API keys and public API

API keys are managed through the authenticated API. Creation returns the secret once; only a SHA-256 hash is stored. Keys are restricted to explicitly allowed businesses, read scopes and an optional expiry. Management requires workspace OWNER/ADMIN or business BUSINESS_ADMIN/ACCOUNTANT privileges.

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/v1/businesses/:businessId/api-keys` | List key metadata for a business |
| POST | `/api/v1/businesses/:businessId/api-keys` | Create a once-shown Bearer key with scopes, allow-list and optional expiry |
| POST | `/api/v1/businesses/:businessId/api-keys/:keyId/revoke` | Revoke a key |
| GET | `/public/v1/businesses/:businessId` | Read the selected business |
| GET | `/public/v1/businesses/:businessId/customers` | Read paginated customers (`customers:read`) |
| GET | `/public/v1/businesses/:businessId/invoices` | Read paginated invoices and current allocations (`invoices:read`) |
| GET | `/public/v1/businesses/:businessId/transactions` | Read paginated transactions (`transactions:read`) |
| GET | `/public/v1/businesses/:businessId/expenses` | Read paginated expenses (`expenses:read`) |

Public routes accept `Authorization: Bearer uj_live_...` only. They do not accept cookies or session auth. Pagination defaults to 50 rows and has a maximum `pageSize` of 100. The current rate limiter is in-process; put shared rate limiting at the edge before running multiple API replicas. These endpoints are read-only and do not support writes, bulk operations or webhook administration.


### Accounting provider connections

The authenticated Settings UI manages provider OAuth connections for QuickBooks Online, Xero, Sage Accounting and Zoho Books. These routes connect and test the provider account; they do **not** yet create, update or import accounting records.

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/v1/businesses/:businessId/integrations` | List provider readiness and connection metadata |
| POST | `/api/v1/businesses/:businessId/integrations/:provider/connect` | Start provider OAuth and return the authorization URL |
| GET | `/api/v1/integrations/callback` | Consume one-use OAuth state and store encrypted provider tokens |
| POST | `/api/v1/businesses/:businessId/integrations/:provider/test` | Read-only provider connection/tenant health test |
| POST | `/api/v1/businesses/:businessId/integrations/:provider/refresh` | Refresh an expiring access token and persist token rotation |
| PATCH | `/api/v1/businesses/:businessId/integrations/XERO/tenant` | Select an organisation from the Xero tenant list |
| DELETE | `/api/v1/businesses/:businessId/integrations/:provider` | Disconnect and erase stored tokens |

Register the exact callback `{API_PUBLIC_URL}/api/v1/integrations/callback` in each provider console and set `INTEGRATION_REDIRECT_URI` to that same value. Production callback URLs must be HTTPS. Set provider IDs/secrets only on the server. Set and back up a dedicated `DATA_ENCRYPTION_KEY`; it protects OAuth tokens and webhook signing secrets. Token fields are encrypted at rest and are not returned to the UI.

Provider connections are verified only after a real OAuth callback. During local development, provider credentials were not configured, so OAuth handshakes were tested with mocked provider responses only. The current integration foundation intentionally does not push invoices, expenses or payments. Existing CSV export profiles remain the supported hand-off until account/contact mapping, tax handling, idempotent financial sync and provider sandbox certification are added.

### Overdue document request worker

Start the independent overdue notification worker with `pnpm --filter @ujumu/api documents:overdue-worker`. It finds active requests whose due date has passed, claims rows with database leases, and dispatches the configured `DOCUMENT_REQUEST_OVERDUE` notification plus `document_request.overdue` webhook. It records a notified marker and bounds repeated failures. It is not started by the API server. Since external delivery is at-least-once, a crash after provider acceptance but before the marker commits can cause a retry; consumers should deduplicate webhook event IDs.

### Webhook endpoints and delivery worker

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/v1/businesses/:businessId/webhook-endpoints` | List endpoint metadata |
| POST | `/api/v1/businesses/:businessId/webhook-endpoints` | Create endpoint; signing secret is returned once |
| PATCH | `/api/v1/businesses/:businessId/webhook-endpoints/:endpointId` | Enable/disable an endpoint |
| DELETE | `/api/v1/businesses/:businessId/webhook-endpoints/:endpointId` | Delete an endpoint |

Webhook signing secrets are encrypted using AES-256-GCM and `DATA_ENCRYPTION_KEY`. Public destinations require HTTPS and DNS checks reject non-public addresses. Endpoint creation is blocked until the encryption key is configured. The optional localhost HTTP exception is development-only.

Start the separate worker with `pnpm --filter @ujumu/api webhooks:worker`. The API server does not start it. It claims delivery rows with database leases, signs raw JSON with HMAC-SHA256, and retries failures with bounded backoff. Headers: `X-Ujumu-Event`, `X-Ujumu-Delivery`, `X-Ujumu-Event-Id`, `X-Ujumu-Timestamp`, `X-Ujumu-Signature`. Verify `X-Ujumu-Signature` against the HMAC-SHA256 of `<timestamp>.<raw request body>` using the endpoint's signing secret. Delivery is at-least-once, so receivers should deduplicate by delivery ID.

Events wired today: reconciliation completed, aggregate unmatched exceptions, exception assignment, document request creation and overdue document requests (via the separate overdue worker). The source write and outbox event commit are not one database transaction; a process crash between them can lose an event. This limitation must be resolved before claiming strict financial event delivery.

The webhook and overdue workers require `DATABASE_URL` and `DATA_ENCRYPTION_KEY`. No real external endpoint or WhatsApp recipient was contacted during development verification.

## Conventions

- Validate params, query and body with Zod before calling services.
- Throw `ValidationError` or another `AppError` from `@ujumu/shared`.
- Never return stack traces, SQL errors or connection strings to clients.
- Log unexpected errors with the request ID; do not log request bodies or
  financial values.
- Request IDs are UUIDs. A valid incoming `x-request-id` is preserved.
- Every business-scoped operation must receive an explicit authorised
  `businessId`. Authentication and authorisation are implemented in M2.

## Authentication

Session authentication protects the `/api/v1` management routes, including provider, API-key and webhook administration. OAuth callback is the deliberately public, one-use state-validated exception. Public `/public/v1` endpoints use a separate Bearer API-key verifier and cannot authenticate session routes.
