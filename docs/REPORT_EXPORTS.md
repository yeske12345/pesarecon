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
- PDF exports, scheduled reports and external accounting integrations are out of scope for this beta.
