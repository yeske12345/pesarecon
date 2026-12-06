# Band 3: Expenses & Cash Flow

**Status:** IMPLEMENTED AND VERIFIED in local development; not production-released
**Working branch:** `beta-build`
**Scope:** Roadmap capabilities #17–20
**Product goal:** Give an accountant a reliable view of business spending, upcoming bills and budget performance without turning Ujumu into a general ledger.

## Included capabilities

| # | Capability | Delivery |
|---:|---|---|
| 17 | Expense register and receipt attachments | Business-scoped expense records, supplier, category, dates, amount, notes, status, private receipt uploads and authenticated downloads |
| 18 | Recurring expense templates | Reusable weekly/monthly/quarterly/annual schedules that generate reviewable expense drafts |
| 19 | Budgets and spending categories | Monthly category budgets, actual spend, remaining amount and variance |
| 20 | Cash-flow calendar | Due-date view combining reversal-aware outstanding invoice balances with planned bills and recorded-but-unpaid expenses |

## Domain decisions

1. **Money:** KES only for this release; store amounts as positive integer minor units. Never calculate with floating point.
2. **Expense lifecycle:** `PLANNED` means an expected bill, `RECORDED` means an incurred expense, `PAID` means settled, and `VOID` excludes a cancelled/invalid record. Only `RECORDED` and `PAID` count as actual budget spend. `PLANNED` never inflates actuals.
3. **Cash flow:** Collections are derived from invoice amount less effective allocations plus allocation reversals, not from invoice status alone. Outflows include `PLANNED` and `RECORDED` expenses that are not paid/void, using their due date. Missing dates remain visible as undated items. Payment promises and recurring templates are not cash; neither is counted until an expense draft exists. Label all collection and bill amounts as expected, not bank balances or guaranteed cash.
4. **Categories:** Categories belong to one business. Seed a modest standard category set idempotently and allow authorised users to add/rename/deactivate custom categories. Deactivated categories remain attached to historical expenses but cannot be selected for new records/budgets.
5. **Recurring templates:** Templates store cadence and next occurrence. Generation is an explicit user action, creates a `PLANNED` expense draft and advances the occurrence cursor atomically. A unique template/occurrence constraint makes retries idempotent. Do not add a background worker or pretend drafts are automatically generated.
6. **Receipts:** Store files under the existing private upload root using random server-generated keys, restrictive permissions and no public/static serving. Allow only PDF/JPEG/PNG/WebP, validate actual file signatures as well as declared MIME, cap each file at 10 MiB, and scope all attachment reads/deletes to the selected business and expense. Never expose a filesystem path.
7. **Permissions:** Follow existing business membership rules. VIEWER can read; ACCOUNTANT and BUSINESS_ADMIN can perform day-to-day writes; workspace owners/admins retain existing elevated access. Enforce authorization in the API, not only in the UI.
8. **Audit and isolation:** Audit financial record creation/edits/status changes, budget changes, recurring draft generation and attachment mutations. Enforce composite business/category/template relationships and test cross-business ID substitution.
9. **UI:** Add a real Expenses area with register, categories/budgets, recurring templates and cash-flow views. Reuse current app layout, business selector, form/table patterns and download/upload helpers. Include loading, empty, error and permission states.
10. **Migration:** Add new tables/indexes/checks in a new migration only. Never edit migrations already applied to the local database. Preserve all pre-existing uncommitted work.

## API / data model target

- `expense_categories`: business-scoped names, active flag, stable IDs and audit metadata.
- `expenses`: business/category, supplier, description, expense date, optional due date, amount minor, KES currency, lifecycle status, optional recurring-template occurrence identity and audit metadata.
- `expense_attachments`: business/expense, random storage key, safe display filename, validated media type, byte count, uploader and timestamp.
- `recurring_expense_templates`: business/category, supplier/description, amount, cadence, next occurrence, optional end date, active state and audit metadata.
- `monthly_budgets`: unique business/category/month and positive budget amount.
- Composite constraints must ensure each category/template/attachment/expense belongs to the same business.

Route names and DTO shapes may follow established project conventions; keep the API typed and validate all input.

## Acceptance criteria

- Create, edit, list, filter and transition expenses; enforce status/date/amount invariants and business isolation.
- Upload and retrieve valid receipts through authenticated private endpoints; reject spoofed types, excessive size, path traversal and cross-business access.
- Generate recurring drafts manually; repeated requests for one occurrence produce one expense only; generated drafts are not actual spend.
- Create/update monthly budgets and display actuals/remaining/variance from eligible expenses only.
- Cash-flow view uses real invoice balances and real expense records, includes overdue and undated items, and never counts promises/templates as cash.
- Unit, route/authorization, PostgreSQL integration and web tests cover money arithmetic, tenancy, lifecycle, attachments, idempotency, budget totals and cash-flow math.
- Full workspace tests, typecheck, production build, migration check and diff check pass. Browser smoke is run where practical.
- Update `docs/FEATURE_SPACE_ARCHITECTURE.md` and `docs/COMING_SOON.md` to reflect only verified completion.

## Explicit non-goals

- Recurring invoice generation (#15), automatic/background recurring generation, automatic bill payment or bank-feed ingestion.
- Double-entry accounting, tax calculation/filing, eTIMS transmission, multi-currency, supplier portal, OCR, or automatic matching of M-Pesa debits to expenses.
- Forecasting from payment promises, unpaid recurring templates or unsupported assumptions.
- Commit, push, merge, production migration or deployment.


## Implementation and verification record

- Additive migration: 0023_clean_alice.sql, applied to the local development database only.
- API: authenticated business-scoped expense/category/budget/template/cash-flow routes; viewer read-only and accountant/business-admin/owner write permissions; audit events for financial and configuration mutations.
- Receipts: private storage under the configured import upload root in an expenses subdirectory; random storage keys, restrictive directory/file permissions, PDF/JPEG/PNG/WebP signature and declared-type checks, 10 MiB cap, authenticated scoped download/removal, and cleanup on failed metadata persistence.
- Recurring expenses: explicit manual draft generation, transactional cursor advancement and a unique business/template/occurrence constraint; no background worker.
- Verification: full workspace suite 421 tests across 104 files; full typecheck; production build; Drizzle schema check; git diff --check; focused Expenses page tests (5/5) and PostgreSQL integration.
- Release boundary: local development only. No commit, push, merge, production migration or deployment was performed.
