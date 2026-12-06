# Ujumu report exports

## Endpoint

`GET /api/v1/businesses/:businessId/reports/:reportType/export?format=csv|xlsx&from=YYYY-MM-DD&to=YYYY-MM-DD`

The endpoint requires an authenticated user who belongs to the business workspace or has a business membership. A missing business and an inaccessible business return the same not-found response. Responses are attachments with `Cache-Control: private, no-store` and `X-Content-Type-Options: nosniff`.

## Report types

| `reportType` | Contents | Date filter applies to |
|---|---|---|
| `SUMMARY` | Imported payment volume, effective allocations, unmatched value, current outstanding invoice balance, active overpayment value, partial invoice count, open exception count and allocation completion | Payment transaction date for payment metrics, invoice issue date for invoice balances, exception creation date for exception count |
| `OUTSTANDING_INVOICES` | Unpaid and partially paid invoices, current paid/outstanding balances, status, payment reference and import provenance | Invoice issue date |
| `UNALLOCATED_PAYMENTS` | Payments with a remaining unallocated balance, masked payer phone, account/reference, effective allocations, reversals, latest matching outcome and import provenance | Payment transaction date, falling back to row creation date |
| `AUDIT_ACTIVITY` | Event timestamp, action, entity type/id, actor name and request ID | Audit event creation date |

Date bounds are inclusive. Either bound can be omitted. If both are supplied, the end date must not precede the start date and the selected range may span at most 367 calendar dates. With no date bounds, the report covers all available history. Invoice outstanding balances are current balances for invoices issued in the selected period, not historical point-in-time balances.

## Safety and data handling

- Every report is generated from server-side PostgreSQL data and is scoped to the requested business after membership verification.
- Money is calculated using integer minor units and formatted as currency text without floating-point arithmetic.
- Invoice paid balances subtract allocation reversals. Payment unallocated balances subtract effective allocations and linked transaction reversals.
- Payer phone numbers are masked to the final four digits. Raw phone numbers and raw audit before/after JSON are not exported.
- CSV values are quoted and formula-like text is prefixed to prevent spreadsheet formula injection. XLSX user-provided values are written as string cells, never formulas.
- Each report is limited to 50,000 rows. Narrow the date range when the limit is exceeded.
- Exports are generated on demand; uploaded files and report contents are not persisted as a second export copy.

## Current limitations

- KES is the only supported business currency in this beta.
- Summary cards on the reports page remain the live all-time dashboard snapshot; the date range applies to the downloaded report.
- PDF branding is text and colour only: practice name, an accessible accent colour and an optional footer note. Logo uploads are not supported in this release, and report rendering never fetches a remote image.

## PDF reports and practice branding (Band 1)

`format=pdf` renders the same four report types as a paginated, client-ready PDF. Workspace branding is stored per practice in `workspace_report_branding` and managed through:

- `GET /workspaces/:workspaceId/report-branding` — any workspace member; returns the saved identity or the practice-name default.
- `PUT /workspaces/:workspaceId/report-branding` — workspace `OWNER`/`ADMIN` only. `practiceName` (1–120 chars), `accentColor` (six-digit hex; relative luminance must be ≤0.179 so white header text meets 4.5:1 contrast) and optional `footerNote` (≤200 chars). Unknown fields such as logo URLs are rejected.

The branding is applied to the PDF header band and footer. The per-request `preparedBy` value remains available for one-off attribution. Branding never crosses workspace boundaries, and changing it does not alter report data.

## Practice-wide activity and analytics (Band 1)

- `GET /workspaces/:workspaceId/activity?from&to&businessId&actorUserId&action&limit` — audits scoped to businesses the caller may access, with optional client, actor (UUID) and action filters (limit 1–200, default 50). The response also lists the accessible actors seen in the filtered scope for the UI actor selector. Responses contain safe metadata only (actor name, entity type/id, request ID); audit payloads are never exposed.
- `GET /workspaces/:workspaceId/analytics?from&to` — server-side portfolio aggregates in integer minor units over accessible businesses only, plus an open-exception breakdown. Currency totals are summed in stored minor units (KES is the only supported currency).
- `GET /workspaces/:workspaceId/analytics/export` — the same aggregates as a CSV download with formula-injection protection.

## Customer aliases, matching settings, bulk actions and schedules (Band 1)

- Customer aliases are business-scoped (`customer_aliases`, unique per business after normalisation) and managed via `GET/POST /businesses/:businessId/customers/:customerId/aliases` and `DELETE .../aliases/:aliasId`. Adds and removals are audited. Aliases only contribute weak candidate evidence — they never create an exact match or an allocation. Enhanced reference normalisation likewise affects similarity evidence only, never exact matching.
- Per-business matching settings live in `business_reconciliation_settings`, exposed at `GET/PUT /businesses/:businessId/reconciliation-settings`, and are snapshotted onto every reconciliation run (`reconciliation_runs.settings_snapshot`). Defaults preserve the previous safe behaviour; the probabilistic score floor (0.65) cannot be lowered. No setting accepts a proposal or allocates automatically.
- Bulk exception actions use `POST /businesses/:businessId/exceptions/bulk` with an `Idempotency-Key`: explicit IDs (≤50), one transaction, durable `bulk_operations` record, per-record outcomes and replay safety. Bulk proposal acceptance uses `POST /businesses/:businessId/reconciliation-runs/:runId/proposals/bulk-accept` and only accepts high-confidence exact-reference proposals without an overpayment; all other proposals must be reviewed individually.
- Reconciliation schedules are stored per business (`reconciliation_schedules`, timezone-aware next-run calculation, unique scheduled run records, advisory-lock claiming in the repository). **Automatic execution is not active in this release**: there is no background worker, the API reports `automaticExecutionEnabled: false`, and runs start only from the explicit `POST .../reconciliation-schedules/:scheduleId/run-now` action, which records COMPLETED/FAILED outcomes.
