# B6 execution ledger

- Ruling: Continue on the existing `beta-build` branch instead of creating another worktree. This branch already isolates beta work from published `main`; a second worktree would add coordination overhead and duplicate the same uncommitted B3–B5 changes. Cost if wrong: less isolation between B6 and earlier beta work.
- Ruling: An automatically accepted match is a proposal classification only; B6 does not write allocations. This preserves the B7 financial transaction boundary. Cost if wrong: the UI must clearly distinguish an accepted match proposal from an applied payment allocation.
- Ruling: Use exact normalized name matching only, not fuzzy matching. Cost if wrong: legitimate spelling variants will remain unmatched and require manual review.
- Ruling: Combined evidence requires an exact amount, exact payer phone and transaction time on/after invoice issue date. There is no invented upper cutoff; due date is context only. Exact name is corroboration, not a substitute for phone. Cost if wrong: old but otherwise matching payments can still appear as review-only suggestions.
- Ruling: Exclude any transaction linked to a reversal/refund from B6 matching, rather than trying to infer a partial net balance. Cost if wrong: partially reversed transactions must wait for B7 reversal-aware handling.
- Ruling: If exact receipt code and exact account reference point to different invoices, treat the transaction as ambiguous and suggest both candidates. Cost if wrong: some legitimate exact matches will require human review.
