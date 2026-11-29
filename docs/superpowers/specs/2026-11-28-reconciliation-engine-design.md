# Reconciliation Engine Design

- **Date:** 2026-11-28
- **Status:** Implementation design for B6
- **Scope:** Deterministic matching and persisted reconciliation run history. Financial allocation commits remain B7.

## Intent

Give accountants an explainable first pass over imported M-Pesa payments and open invoices. The engine should reduce manual search without pretending uncertain evidence is proof. Every input and outcome is scoped to one client business.

## Goals

- Deterministically identify unique exact receipt-code and account-reference matches.
- Suggest, but never auto-accept, matches that rely on combined amount, contact and time evidence.
- Explicitly distinguish ambiguous, unmatched and insufficient-data outcomes, with reasons.
- Exclude reversed, exhausted, ineligible and cross-currency records from matching.
- Respect existing allocations and allocation reversals when calculating available payment and invoice balances.
- Persist immutable run snapshots, proposals and transaction/invoice outcomes.
- Make retries with the same idempotency key return the original run without duplicate proposals or financial effects.
- Keep the pure matching package independent of HTTP, database and UI infrastructure.

## Non-goals

- Creating or reversing allocations. B7 owns financial writes.
- AI, machine-learning or LLM-based matching.
- Fuzzy name matching, OCR, live Daraja calls or bank settlement verification.
- Automatically resolving overpayments or splitting one payment across invoices.
- Frontend reconciliation workflow. B8 consumes the API built here.

## Approaches

1. **Deterministic rules plus review-only candidates (selected).** Exact unique identifiers can be marked automatically accepted as match proposals; combined evidence creates suggestions only. This is reproducible, cheap to run, auditable and compatible with the existing pure TypeScript package.
2. **Weighted score across all evidence (not selected).** Easier to rank candidates, but a score obscures why a result is safe and encourages accidental threshold-based auto-matching.
3. **LLM-based matching (rejected).** Non-deterministic, costly, harder to audit and inappropriate as authority for financial matching.

## Inputs and eligibility

- Transactions: same business, incoming `CREDIT`, type `PAYMENT`, not themselves reversals/refunds, not reversed by another transaction, positive unallocated balance, and within the optional inclusive transaction-date period. Unallocated balance is original amount less effective allocations (allocations minus their reversals).
- Invoices: same business, not void, positive outstanding balance, with outstanding balance calculated from effective allocations. Fully paid invoices are excluded.
- Only matching currencies may be compared.
- Input ordering is normalized by transaction time (nulls last), then stable ID; invoice ordering is issue date, invoice number, then ID.

## Matching rules

1. Normalize identifiers by trimming and case-folding. Do not strip punctuation or invent partial matches.
2. Exact receipt rule: transaction receipt code equals an invoice payment reference or invoice number. Exact account-reference rule: transaction account reference equals an invoice payment reference or invoice number.
3. If an exact identifier points to one eligible invoice, produce one `HIGH` proposal. It is `AUTOMATICALLY_ACCEPTED` only when the available transaction amount does not exceed the invoice's remaining balance. A smaller payment is a valid partial-payment proposal. An overpayment remains `SUGGESTED` for review.
4. If an exact identifier points to multiple invoices, produce suggestions for those candidates and mark the transaction `AMBIGUOUS`; never auto-accept it. If receipt code and account reference uniquely identify different invoices, produce suggestions for both and mark the transaction `AMBIGUOUS` because the identifiers conflict.
5. Combined evidence is suggestion-only. Require an exact amount match to the invoice's outstanding or original amount, an exact normalized payer-phone match, and a transaction date on or after the invoice issue date. There is no invented upper time cutoff: the due date is retained as context and a late payment is labelled as such. An exact normalized payer/customer-name match may corroborate a phone match but cannot replace the required phone evidence. Names are exact normalized matches, not fuzzy matches.
6. If more than one combined-evidence candidate qualifies, mark the transaction `AMBIGUOUS`. One candidate is `SUGGESTED` with `MEDIUM` confidence. No candidate is `UNMATCHED` when usable evidence exists, otherwise `INSUFFICIENT_DATA`.
7. Exact proposals consume only projected invoice outstanding during this run, in deterministic transaction order. Suggestions never consume balances. One payment is not split across multiple invoices in B6.

## Persistence and API

- Add a business-scoped `idempotency_key` and a `rules_version` to reconciliation runs.
- Persist a source snapshot for every transaction outcome and unpaid-invoice outcome, in addition to its explanation, so later edits cannot rewrite the historical run context.
- Add a unique constraint on `(business_id, reconciliation_run_id, transaction_id, invoice_id)` for proposals.
- Add `reconciliation_results` rows for each transaction outcome and each remaining unpaid invoice, preserving explanation and outstanding-balance snapshots.
- `POST /api/v1/businesses/:businessId/reconciliation/runs` requires an idempotency key and optional start/end dates.
- `GET /api/v1/businesses/:businessId/reconciliation/runs` lists recent runs; `GET .../:runId` returns the immutable run, proposals and results.
- Same key and same period returns the existing run. Reusing the key with a different period is a conflict.
- The persistence transaction creates the run, proposals and result rows together. It does not insert into `allocations`.
- Workspace owners, business administrators and accountants may create runs. Viewers may read run history only.

## Consequences and trade-offs

- Combined-evidence candidates require transaction time on or after invoice issue date, with no arbitrary upper cutoff. Due date is context only. This avoids inventing an accounting-policy grace period; candidates remain suggestion-only.
- Exact name matching intentionally misses spelling variations. This is preferable to silently suggesting a wrong person.
- An automatically accepted proposal is a matching decision only; no invoice balance changes until B7 creates a valid allocation.
- Reversed transactions are excluded entirely in B6, including partially reversed records, until B7 defines reversal-aware allocation adjustments. This avoids proposing funds whose net availability is uncertain.
- Run snapshots are immutable. New source data or changed allocations require a new idempotency key and a new run.
