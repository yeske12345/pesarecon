# Synthetic sample files

Ujumu provides two downloadable CSV files for safe local walkthroughs:

- `/sample-mpesa-statement.csv` for M-Pesa statement import. It contains a credit, a withdrawal, a reversal and a repeated receipt to exercise validation and duplicate review. Payer phone fields are intentionally blank.
- `/sample-invoices.csv` for invoice import. It contains three fictional customers/invoices with different values and due dates; it contains no personal phone numbers or email addresses.

Use these files only with a test business and a test payment account. The files are examples, not real customer records and not evidence of a live Safaricom transaction. Downloading the CSV files alone does not create a sample workspace or pre-populate a business.

## Pre-populated local workspace

Run `pnpm demo:seed` with the local API and PostgreSQL running to create a dedicated `Ujumu Sample Workspace` with two businesses: Acacia Traders (Sample) and Jirani Services (Sample). Each has its own payment account and three synthetic invoices. Acacia also has a five-row M-Pesa statement containing four accepted transactions and one exact duplicate receipt, a current reconciliation run and two partial manual allocations against matching invoices. The browser walkthrough accepts one exact-reference proposal into a real allocation, leaving a second exact-reference proposal available for accountant review. The seed command is repeatable and skips completed imports.

The generated demo login is saved to `.demo-credentials.json` in the repository root. The file is git-ignored and created with owner-only permissions. This demo account and data are for local development only.
