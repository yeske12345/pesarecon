# PesaRecon API

Fastify + TypeScript application for the PesaRecon modular monolith.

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
pnpm --filter @pesarecon/api dev
pnpm --filter @pesarecon/api build
pnpm --filter @pesarecon/api start
pnpm --filter @pesarecon/api typecheck
pnpm --filter @pesarecon/api test
```

The `dev` script builds workspace dependencies first, then runs `tsx watch`.

## Environment

Required in production:

- `DATABASE_URL` — PostgreSQL connection string.

Optional:

- `NODE_ENV` (`development`, `test`, `production`; default `development`)
- `APP_NAME` (default `PesaRecon`)
- `APP_VERSION` (default `0.1.0`)
- `HOST` (default `0.0.0.0`)
- `PORT` (default `4000`)
- `LOG_LEVEL` (default `info`)
- `TRUST_PROXY` (default `false`)
- `REQUEST_BODY_LIMIT_BYTES` (default `1048576`)
- `SHUTDOWN_TIMEOUT_MS` (default `10000`)
- `DATABASE_POOL_MAX` (default `10`)
- `DATABASE_CONNECT_TIMEOUT_MS` (default `5000`)
- `DATABASE_IDLE_TIMEOUT_SECONDS` (default `30`)

`.env` files are loaded without a runtime dependency. Existing process
variables win. Never commit real credentials.

## Endpoints

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/v1/health` | Liveness |
| GET | `/api/v1/health/ready` | Readiness, including a database check |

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

## Conventions

- Validate params, query and body with Zod before calling services.
- Throw `ValidationError` or another `AppError` from `@pesarecon/shared`.
- Never return stack traces, SQL errors or connection strings to clients.
- Log unexpected errors with the request ID; do not log request bodies or
  financial values.
- Request IDs are UUIDs. A valid incoming `x-request-id` is preserved.
- Every business-scoped operation must receive an explicit authorised
  `businessId`. Authentication and authorisation are implemented in M2.

## Authentication

Authentication and financial workflows are intentionally not implemented in
this milestone.
