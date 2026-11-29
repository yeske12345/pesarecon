# Synthetic financial fixtures

Every record in this directory is fabricated for automated tests and demos. Never place a real M-Pesa statement, client invoice, phone number or customer identity here.

## Files

- `statements/valid-paybill.csv`: synthetic incoming Paybill payments, including two payments intended to settle one invoice partially and a separate overpayment case.
- `statements/possible-duplicates.csv`: two rows with the same receipt code for duplicate-classification tests. The source rows must remain traceable; do not silently discard them.
- `invoices/valid-invoices.csv`: invoices corresponding to the payment references in the statement fixture.

Amounts are decimal KES values in source-style CSV form. Application code must parse them into integer minor units and must not use floating-point arithmetic for financial calculations.

## Test database reset strategy

PostgreSQL integration tests should create their own uniquely identified synthetic rows inside a database transaction and deliberately roll the transaction back. This keeps tests isolated and repeatable without truncating tables or deleting a developer's database. The current database integration tests follow this pattern. Migrations are applied before integration tests through `pnpm db:migrate`.

The local development database is separate from CI's ephemeral PostgreSQL service. Never point a destructive test/reset operation at a database containing user or client data.
