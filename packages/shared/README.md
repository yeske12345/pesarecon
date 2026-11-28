# @pesarecon/shared

Shared contracts, enumerations, validation schemas and monetary helpers.

## Contents

- `enums/` — domain vocabulary from the product and database designs.
- `contracts/` — API response envelopes and health/readiness shapes.
- `schemas/` — reusable Zod schemas for UUIDs, dates, money, pagination and
  API errors.
- `errors/` — `AppError` hierarchy and stable error codes.
- `money.ts` — exact integer minor-unit parsing, formatting and JSON helpers.

## Money

Financial values are `bigint` minor units. `parseMinorUnits` accepts decimal
strings such as `"1,250.50"` and returns `125050n` without floating-point
arithmetic. Use `minorUnitsToJson` at API boundaries because `bigint` cannot be
serialised by `JSON.stringify`.

## API conventions

Success:

```json
{ "data": { "...": "..." }, "meta": { "...": "..." } }
```

Error:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "The request is invalid.",
    "details": [],
    "requestId": "uuid"
  }
}
```

Clients should branch on `error.code`, not on the message.
