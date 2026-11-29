# Ujumu Accountant Quickstart

This guide covers the controlled beta workflow. Use a test business and synthetic files until a pilot data-handling review has been approved.

## 1. Create your workspace and client businesses

1. Register or sign in.
2. Create a workspace for your accounting practice.
3. Open **Businesses** and add each client as a separate business.
4. Add the client's M-Pesa Paybill, Till, Pochi or other payment account. Keep each business's accounts separate.
5. Assign business members only when they need access. Use Viewer for read-only access.

## 2. Import M-Pesa statements

1. Select the correct client business and payment account.
2. Open **Imports** and upload a Safaricom CSV or supported XLSX statement.
3. Review the source preview and confirm the suggested column mapping. Change it if the source headers differ.
4. Review rejected, exact-duplicate and possible-duplicate rows. A possible duplicate needs an explicit Import or Skip decision.
5. Confirm the import only after checking the row counts. Upload and validation do not create transactions until confirmation.
6. Use **Transactions** to inspect the imported ledger and source provenance.

The original file and source rows are retained in private server storage. Uploads are not public URLs. Re-uploading the same file for the same business/account is blocked.

## 3. Import invoices

1. Open **Invoices** and choose invoice import.
2. Upload a CSV/XLSX with invoice number, amount due and issue date. Customer name, due date, payment reference and description are optional fields.
3. Check the suggested mapping and row-level validation.
4. Confirm the import. Invoice balances are calculated from confirmed allocations, not supplied by the spreadsheet.
5. Imported customer details remain bill-to snapshots. Create or link customer master records deliberately rather than merging people based on names.

## 4. Reconcile and review

1. Open **Reconciliation** and run reconciliation for the selected business.
2. Read the explanation attached to every result. Exact identifiers can produce a proposal; combined or weak evidence may remain a suggestion, ambiguous or unmatched.
3. Accept only proposals that you have checked. Reject incorrect proposals with a reason.
4. Reconciliation creates proposals and review cases. It does not silently allocate money.
5. Use **Exceptions** to assign, review, resolve or dismiss cases with a clear note.

## 5. Record allocations and reversals

- From **Transactions**, choose **Allocate** on an incoming payment with an unallocated balance, select an outstanding invoice and enter the amount. The form checks both balances before saving.
- Partial payments, multiple payments against one invoice and one payment split across invoices are supported.
- The system blocks allocations above the remaining payment or invoice balance. Excess stays unallocated for review.
- Open the invoice from **Invoices**, review its payment allocation history, then choose **Reverse allocation**. Enter the amount and an audit reason. Reversals are append-only; the original allocation remains in the history.
- For an imported M-Pesa reversal/refund debit, choose **Link payment** on its row in **Transactions** and confirm the original incoming payment. A matching account reference is suggested, but the accountant must verify it. The link creates a review trail; existing allocations are not automatically removed.

## 6. Export reports

Open **Reports**, select the report type and optional inclusive date range, then download CSV or XLSX:

- Reconciliation summary
- Outstanding invoices
- Unallocated payments
- Audit activity

Exports are business-scoped, limited to 50,000 rows and 367 days per range. Payer phone numbers are masked; raw audit before/after payloads are not exported. Keep downloaded reports in approved private storage.

## Sample workspace

For local development only, run `pnpm demo:seed`. Run `pnpm e2e:financial` to create a separate synthetic acceptance business and exercise imports through reconciliation, manual partial/split allocations, overpayment handling and reversal review. Each run creates a uniquely named local test business; these records are retained for inspection. It creates a dedicated demo accountant, two synthetic businesses, payment accounts, invoice imports, a statement import and a reconciliation run. Login details are stored in the ignored local file `.demo-credentials.json` with owner-only permissions. Do not copy this file into source control or use the sample account in a hosted environment.

The downloadable CSV examples are also available from the import screens. See [Sample Data](./SAMPLE_DATA.md).

## Beta boundaries

This beta does not connect to live Daraja/STK, process PDF/OCR statements, integrate eTIMS or accounting platforms, or use AI to decide matches. It is not a public production SaaS release. Use synthetic data by default; use pilot client data only after the security, privacy, backup and access-control gates are signed off.
