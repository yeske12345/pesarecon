# Financial Operations Design

- **Date:** 2026-11-28
- **Status:** B7 implementation design
- **Scope:** Allocation commits, manual allocations, allocation reversals, reversal review and exception workflow.

## Intent

Turn reviewed reconciliation evidence into financial allocations without allowing concurrent requests, retries, reversals or cross-business identifiers to corrupt balances.

## Financial invariants

1. All money remains integer minor units represented as bigint in domain logic and decimal strings at API boundaries.
2. An effective allocation is its original amount less all recorded allocation reversals. Reversals are append-only and cannot exceed the allocation's remaining effective amount.
3. A transaction's total effective allocations cannot exceed its amount, adjusted conservatively for linked transaction reversals.
4. An invoice's total effective allocations cannot exceed its amount due.
5. One transaction can fund multiple invoices; one invoice can receive multiple transactions; allocations may be partial.
6. Excess payment value remains unallocated. No implicit write-off, credit note or overpayment allocation is permitted.
7. Transaction, invoice, allocation, proposal and reversal identifiers must all resolve inside the same business.
8. Financial writes, proposal state changes and audit events commit or roll back together.
9. Allocation and reversal requests are idempotent. Reusing a key with different input is a conflict.
10. No financial record or audit event is deleted to correct a mistake.

## Concurrency strategy

- Every allocation operation runs in one PostgreSQL transaction.
- Lock the transaction row and invoice row with `FOR UPDATE` in a stable order before calculating effective balances.
- Calculate effective allocations from committed allocation rows minus their reversal rows after locks are held.
- Proposal acceptance locks and validates the referenced proposal in the same transaction and has a unique allocation-to-proposal relationship.
- Reversal operations lock the allocation row before calculating its effective remaining amount.
- All API routes re-check membership and role inside the operation transaction; an earlier route-level check is not the financial authorization boundary.

## API contract

- `POST /businesses/:businessId/transactions/:transactionId/allocations`: manual allocation with invoice ID and positive amountMinor; requires Idempotency-Key.
- `POST /businesses/:businessId/reconciliation-runs/:runId/proposals/:proposalId/accept`: commit one eligible proposal; requires Idempotency-Key.
- `POST /businesses/:businessId/allocations/:allocationId/reversals`: partial or full allocation reversal with positive amountMinor and non-empty reason; requires Idempotency-Key.
- `POST /businesses/:businessId/transactions/:transactionId/link-reversal`: explicitly link an imported REVERSAL/REFUND debit to one original PAYMENT credit in the same business. Never infer this link from amount alone.
- `GET /businesses/:businessId/exceptions`: business-scoped exception inbox with status/type filters.
- Exception assignment and resolution endpoints record actor, note, state transition and audit event.

## Reversal policy

- A transaction reversal/refund is a separate imported transaction linked to the original. It is not an ordinary incoming payment.
- Linking a reversal does not silently erase or rewrite allocations. If the original payment has allocations, create a REVERSAL_REVIEW exception. The accountant must explicitly reverse the affected allocation amount(s), preserving the allocation history.
- Until a linked transaction reversal is reviewed, the original payment is ineligible for new reconciliation allocations. This conservative policy avoids spending funds already reversed by Safaricom.
- Multiple linked debit reversals are allowed only while their aggregate does not exceed the original payment amount. Duplicate linking and cross-business links are rejected.

## Proposal policy

- Only a proposal belonging to the supplied business and run may be accepted.
- Rejected, expired or already-consumed proposals cannot create a second allocation.
- A suggested proposal requires an explicit human acceptance.
- An automatically accepted proposal still requires the B7 financial commit endpoint; B6 itself never changed balances.
- The proposed amount is revalidated against current transaction availability and invoice outstanding balance at commit time. A stale proposal fails safely and remains reviewable.
- An overpayment suggestion may allocate only the currently outstanding invoice balance if the user explicitly accepts that amount; the excess stays unallocated. The endpoint never silently allocates beyond the invoice.

## Exception policy

- Reconciliation outcomes can open or refresh cases for unmatched payments, ambiguous matches and unpaid invoices.
- Allocation outcomes can create partial-payment and overpayment cases.
- Linked reversals affecting allocated payments create reversal-review cases.
- Active duplicate cases should be reused rather than multiplied on every rerun. Resolution history remains auditable.
- Resolution is a workflow state, not a financial write. Financial correction requires the corresponding allocation/reversal endpoint.

## Non-goals

- Daraja API calls, bank settlement reconciliation, automated refunds, write-offs, credit notes, accounting journals or AI decisions.
- Automatic proportional reversal of invoice allocations when a transaction is reversed.
- Browser reconciliation/exception UI; that is B8.

## Consequences

The design intentionally prefers a visible unallocated balance and an exception over silent over-allocation or automatic reversal allocation guesses. Accountants retain control over which invoice allocation a reversal should undo.
