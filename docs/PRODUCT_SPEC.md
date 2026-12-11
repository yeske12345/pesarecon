# Ujumu
## Product Specification

**Document:** PRODUCT_SPEC.md  
**Version:** 0.1  
**Status:** Draft for review  
**Product:** Ujumu
**Initial market:** Kenya  
**Primary payment source:** M-Pesa  
**Primary user:** Accountants and bookkeepers managing multiple businesses

## Current implementation boundary (2026-12-06)

The current development build extends the original reconciliation product with monthly-close workflows, recurring invoice templates (manual DRAFT generation only), a separate exception-evidence workflow, private local document storage, and one-to-one exact bank-to-invoice/expense evidence matching. These bank links are human-confirmed evidence records, not payment allocations or ledger postings. Branch entities/permissions, a logged-in client inbox, general-purpose split/partial bank reconciliation, accounting-provider financial synchronisation, live Daraja C2B and OCR are not complete capabilities. See docs/QA/MASTER_QA_PLAN.md for the verified scope and outstanding release gates.

---

---

# 1. Product Overview

## 1.1 What is Ujumu?

Ujumu is a payment reconciliation workspace designed primarily for accountants and bookkeepers who manage financial records for multiple businesses.

It allows an accountant to import M-Pesa transaction records and expected payments, automatically identify reliable matches, investigate discrepancies, manually resolve uncertain records, and produce reconciliation reports.

The product focuses on the reconciliation work that happens after payments have been received.

Ujumu is not an M-Pesa payment processor, mobile wallet, accounting system, or replacement for Safaricom's payment infrastructure.

## 1.2 The Problem

Businesses receive payments through M-Pesa, but their financial records may be maintained separately in spreadsheets, accounting software, invoicing systems, or manual records.

Accountants must establish:

- Which payments correspond to which invoices.
- Which invoices remain unpaid.
- Which payments cannot be identified.
- Whether a customer paid partially or more than expected.
- Whether a transaction was duplicated, reversed, or refunded.
- Whether all imported payments have been accounted for.

This process can become time-consuming when an accountant manages several businesses with different payment accounts and record formats.

Ujumu aims to reduce manual matching work while preserving human control over uncertain financial decisions.

## 1.3 Product Goal

Build a reliable reconciliation workspace that enables an accountant to:

1. Manage multiple client businesses.
2. Import payment transaction records.
3. Import expected payments and invoices.
4. Automatically match transactions to invoices when evidence is sufficiently strong.
5. Investigate unmatched and ambiguous records.
6. Record manual reconciliation decisions.
7. Monitor reconciliation progress.
8. Generate useful financial summaries and exports.

## 1.4 Product Positioning

Ujumu is an accountant-oriented reconciliation and exception-management tool.

Its differentiation is not simply converting M-Pesa statements into spreadsheets or generating invoices.

Its intended value is bringing payment records and expected payments together across multiple businesses, applying explainable matching rules, and providing a structured workflow for resolving discrepancies.

This positioning remains a hypothesis until validated with working accountants and pilot users.

---

# 2. Target Users

## 2.1 Primary User: Accountant / Bookkeeper

The primary user manages financial records for multiple client businesses.

Typical responsibilities:

- Importing payment statements.
- Importing invoices or expected-payment records.
- Matching received payments.
- Investigating discrepancies.
- Maintaining reconciliation records.
- Preparing month-end reports.

The product must make switching between client businesses straightforward without compromising data isolation.

## 2.2 Secondary User: Business Owner

A business owner may eventually use Ujumu to monitor their own business's payment reconciliation.

This is a future expansion path, not the primary workflow for the initial release.

## 2.3 Initial User Roles

The first release will support:

**Workspace Owner**
- Owns an accountant workspace.
- Creates and manages client businesses.
- Manages workspace access.
- Can access all businesses within the workspace.

**Workspace Member**
- Can access businesses explicitly assigned to them.
- Can perform permitted reconciliation tasks.
- Cannot access unassigned businesses.

The initial release does not require a complex enterprise role hierarchy.

---

# 3. Core Product Concepts

## 3.1 Workspace

A workspace represents an accountant or bookkeeping organisation.

It contains users, client businesses, and workspace-level settings.

## 3.2 Client Business

A business managed by an accountant.

Each business has its own:
- Payment accounts.
- Imported transaction records.
- Customers.
- Invoices.
- Reconciliation runs.
- Exceptions.
- Reports.

Business records must remain isolated from other businesses.

## 3.3 Payment Account

A payment account identifies the source from which payment records originate.

Initial supported account categories:

- M-Pesa Paybill.
- M-Pesa Till.
- M-Pesa Pochi, where usable statement data is available.

A business may have multiple payment accounts.

## 3.4 Transaction

A transaction represents a payment record imported from a payment statement.

It has:
- An original source record.
- Normalized transaction details.
- A source import batch.
- A business and payment account association.
- A unique identity or duplicate-detection fingerprint where possible.

Original imported data must be preserved.

## 3.5 Invoice

An invoice represents an expected payment.

Recurring invoices use a separate template record. A human can generate one occurrence as a DRAFT using the template's next due date. Template occurrence identity is unique per business/template/date, and the generated draft snapshots customer details and amount. Drafts cannot be allocated, reconciled, counted as receivables, included in cash-flow expectations or sent as payment reminders. A user with invoice-management permission must explicitly issue a draft to change it to OPEN. There is no automatic issuing, emailing, payment posting or recurring scheduler.

It may contain:
- Invoice number.
- Customer information.
- Amount due.
- Issue date.
- Due date.
- Payment reference.
- Current payment balance.

## 3.6 Allocation

An allocation links a payment transaction to an invoice.

Allocations support:

- One payment settling one invoice.
- Multiple payments settling one invoice.
- One payment being distributed across multiple invoices.
- Partial settlement.
- Overpayment detection.

An allocation must never exceed the available unallocated payment amount or the remaining invoice balance without an explicitly supported adjustment.

---

# 4. Core User Workflows

## 4.1 Create a Workspace

1. User registers an account.
2. User creates an accountant workspace.
3. Workspace owner can invite or add members.
4. Workspace owner creates client businesses.

## 4.2 Create a Client Business

1. Open the accountant workspace.
2. Create a client business.
3. Enter business name and basic details.
4. Add one or more payment accounts.
5. Open the business workspace.

Each business starts with its own independent records.

## 4.3 Import M-Pesa Transactions

1. Select a client business.
2. Open Imports.
3. Select a payment account.
4. Upload a CSV or XLSX statement.
5. Select or configure the appropriate column mapping.
6. Preview the detected records.
7. Validate the records.
8. Confirm the import.
9. View the import summary.

The system must report:
- Successfully imported records.
- Rejected records.
- Potential duplicates.
- Records requiring attention.

The system must preserve the original uploaded file and source record information according to the application's retention policy.

An unsuccessful import must not leave partially created financial records without a traceable processing state.

## 4.4 Import Invoices

1. Select a client business.
2. Open invoice imports.
3. Upload a CSV or XLSX file.
4. Map invoice columns.
5. Preview the records.
6. Validate required fields.
7. Confirm the import.
8. Review successful and rejected records.

The system must detect duplicate invoice identifiers within the relevant business.

Invoice import must not silently overwrite existing invoice balances or payment allocations.

## 4.5 Run Reconciliation

1. Select a client business.
2. Select the relevant transaction records or import period.
3. Select the invoices to reconcile against.
4. Start a reconciliation run.
5. The matching engine evaluates eligible records.
6. The system presents confirmed matches, suggested matches, and unresolved records.
7. The accountant reviews the results.

A reconciliation run must preserve its execution history and the decisions produced by that run.

## 4.6 Resolve Exceptions

The accountant can investigate:

- Unmatched payments.
- Unpaid invoices.
- Ambiguous payment candidates.
- Partial payments.
- Overpayments.
- Potential duplicates.
- Reversal or refund-related discrepancies.

The accountant can manually match a payment to an invoice when sufficient evidence exists.

Every manual decision must record:
- The user responsible.
- The affected records.
- The action performed.
- The reason or explanation where required.
- The time of the decision.

The system must prevent invalid allocations and conflicting financial decisions.

## 4.7 Review Reports

The accountant can view:

- Total imported payments.
- Matched payment amounts.
- Unmatched payments.
- Outstanding invoice balances.
- Partially paid invoices.
- Overpayments.
- Reconciliation completion.

Reports must be filterable by business and date range.

The initial release must support CSV and Excel exports of relevant reconciliation records.

---

# 5. Functional Requirements

Requirements marked P0 are mandatory for the initial release.

## 5.1 Identity and Workspace Management

| ID | Requirement | Priority |
|---|---|---|
| ID-01 | Users can register and authenticate. | P0 |
| ID-02 | Users can create accountant workspaces. | P0 |
| ID-03 | Workspace owners can create client businesses. | P0 |
| ID-04 | Workspace owners can invite or add workspace members. | P0 |
| ID-05 | Business access is restricted to authorised members. | P0 |
| ID-06 | Users can switch between accessible businesses. | P0 |

## 5.2 Payment Accounts

| ID | Requirement | Priority |
|---|---|---|
| PA-01 | A business can have multiple payment accounts. | P0 |
| PA-02 | Payment accounts have a type and identifying details. | P0 |
| PA-03 | Imported transactions are associated with their payment account. | P0 |

## 5.3 Transaction Imports

| ID | Requirement | Priority |
|---|---|---|
| IM-01 | Users can upload CSV statements. | P0 |
| IM-02 | Users can upload XLSX statements. | P0 |
| IM-03 | Users can map source columns to internal fields. | P0 |
| IM-04 | Users can preview records before confirming imports. | P0 |
| IM-05 | Invalid records are reported with understandable errors. | P0 |
| IM-06 | Original source records are preserved. | P0 |
| IM-07 | Import batches have processing states and summaries. | P0 |
| IM-08 | Duplicate imports are detected and safely handled. | P0 |
| IM-09 | Different statement layouts can use separate mappings. | P0 |

## 5.4 Invoice Imports and Management

| ID | Requirement | Priority |
|---|---|---|
| INV-01 | Users can import invoices through CSV. | P0 |
| INV-02 | Users can import invoices through XLSX. | P0 |
| INV-03 | Users can preview and validate invoice imports. | P0 |
| INV-04 | Invoice identifiers are checked for duplicates. | P0 |
| INV-05 | Users can view individual invoice details. | P0 |
| INV-06 | Users can create recurring templates and manually generate idempotent DRAFT invoices; a human explicitly issues each draft. | P1 |
| INV-06 | Invoice balances reflect valid payment allocations. | P0 |

## 5.5 Reconciliation Engine

| ID | Requirement | Priority |
|---|---|---|
| REC-01 | The system can match exact M-Pesa receipt codes where available. | P0 |
| REC-02 | The system can match exact invoice or account references. | P0 |
| REC-03 | The system can generate candidate matches using amount, phone number and time. | P0 |
| REC-04 | Automatic matching occurs only when the evidence meets defined rules. | P0 |
| REC-05 | Ambiguous matches require human review. | P0 |
| REC-06 | The system supports partial payments. | P0 |
| REC-07 | The system supports multiple payments against one invoice. | P0 |
| REC-08 | The system supports allocating one payment across multiple invoices. | P0 |
| REC-09 | Each reconciliation run is recorded. | P0 |
| REC-10 | Matching decisions retain their explanation and provenance. | P0 |

## 5.6 Exception Management

| ID | Requirement | Priority |
|---|---|---|
| EX-01 | Users can view unmatched payments. | P0 |
| EX-02 | Users can view unpaid invoices. | P0 |
| EX-03 | Users can review ambiguous candidates. | P0 |
| EX-04 | Users can manually match valid payment and invoice records. | P0 |
| EX-05 | Users can reverse or correct an allocation through an auditable action. | P0 |
| EX-06 | The system identifies potential overpayments. | P0 |
| EX-07 | Exception resolution history is retained. | P0 |

## 5.7 Audit and Reporting

| ID | Requirement | Priority |
|---|---|---|
| AUD-01 | Important financial actions generate audit events. | P0 |
| AUD-02 | Users can inspect relevant transaction history. | P0 |
| AUD-03 | Users can view business-level reconciliation summaries. | P0 |
| AUD-04 | Users can filter records by date and status. | P0 |
| AUD-05 | Users can export relevant records to CSV. | P0 |
| AUD-06 | Users can export relevant records to XLSX. | P0 |

---

# 6. Matching Rules

The matching engine must favour correctness over the number of automatic matches.

## 6.1 Matching Priority

The initial matching hierarchy is:

**Rule 1: Exact receipt code**

A unique transaction receipt code provides strong evidence of payment identity.

**Rule 2: Exact payment reference**

An exact invoice or account reference can establish a match when it identifies a unique eligible invoice.

**Rule 3: Combined evidence**

Amount, payer phone number and transaction time may generate a candidate match.

**Rule 4: Human review**

Records without sufficiently strong evidence remain unresolved until an accountant reviews them.

## 6.2 Automatic Matching

The system may automatically match a transaction only when:

- The evidence satisfies a defined matching rule.
- The candidate is unique.
- The transaction is eligible for allocation.
- The invoice has sufficient remaining balance, or an explicitly supported overpayment condition is identified.
- The proposed allocation does not violate financial constraints.

A matching score may assist candidate ranking, but a score alone must not authorise automatic allocation.

## 6.3 Partial Payments

Example:

Invoice INV-001 has an amount due of KES 10,000.

The business receives:
- Payment A: KES 4,000.
- Payment B: KES 3,000.
- Payment C: KES 3,000.

The system must allow all three transactions to be allocated to the same invoice.

The invoice becomes fully paid only when valid allocations total KES 10,000.

## 6.4 Overpayments

If an invoice is KES 10,000 and an eligible payment of KES 12,000 is allocated:

- KES 10,000 settles the invoice.
- KES 2,000 remains unallocated or is handled through an explicitly supported adjustment.

The system must not silently discard the excess.

## 6.5 Reversals and Refunds

Reversals and refunds must be represented in the financial model from the beginning.

The system must preserve the original transaction and its relationship to the reversal or refund.

A reversal must not be treated as an unrelated ordinary payment.

Advanced reversal workflows may be expanded after the initial release, but the initial financial model must not make reversal handling impossible.

---

# 7. Financial Integrity Rules

These rules apply throughout the application.

1. Original imported transaction data is immutable after import.
2. Financial changes must be traceable.
3. A transaction cannot be allocated beyond its available amount.
4. An invoice cannot be settled beyond its outstanding balance without an explicit overpayment treatment.
5. A transaction and invoice must belong to the same client business before they can be allocated.
6. A transaction cannot be silently imported twice.
7. Reversals must retain a relationship to the affected original transaction.
8. Manual allocation changes must be auditable.
9. Failed imports must not create untraceable partial financial records.
10. Reconciliation runs must retain their history.
11. Monetary values must use precise decimal or integer minor-unit representations, never floating-point arithmetic for financial calculations.
12. Concurrent operations must not create duplicate or conflicting allocations.

---

# 8. Import and Data Handling Boundaries

## 8.1 Initial Supported Formats

- CSV.
- XLSX.

## 8.2 Initial Import Types

- M-Pesa transaction statements.
- Invoice and expected-payment spreadsheets.

## 8.3 Statement Format Variations

Different M-Pesa account types and statement formats may contain different fields.

The system must therefore support configurable column mapping rather than assuming every statement uses one universal layout.

## 8.4 Import Validation

The system must identify:

- Missing required columns.
- Invalid dates.
- Invalid amounts.
- Missing transaction identifiers where required.
- Unsupported transaction types.
- Duplicate records.
- Malformed rows.

The user must be able to understand why a record was rejected.

## 8.5 Data Provenance

The system must retain enough information to trace a normalized transaction back to:

- Its original uploaded file.
- Its import batch.
- Its original source row.
- Its normalized representation.

---

# 9. Initial Release Scope

## 9.1 Included in MVP

- Accountant workspaces.
- Multiple client businesses.
- User authentication.
- Business memberships and access control.
- Multiple payment accounts per business.
- CSV and XLSX M-Pesa statement imports.
- CSV and XLSX invoice imports.
- Configurable column mapping.
- Import validation and previews.
- Original record preservation.
- Duplicate detection.
- Normalized transaction records.
- Invoice management.
- Deterministic matching.
- Candidate match suggestions.
- Partial payment allocation.
- Multiple payments against one invoice.
- One payment allocated across multiple invoices.
- Unmatched payment management.
- Unpaid invoice management.
- Manual exception resolution.
- Overpayment identification.
- Reversal/refund-aware financial data model.
- Audit history.
- Reconciliation summaries.
- CSV and XLSX exports.

## 9.2 Explicitly Excluded from MVP

- Live Daraja API integration.
- Automatic payment collection.
- STK Push.
- PDF statement extraction and OCR.
- Bank statement reconciliation.
- Automatic bank settlement verification.
- Direct accounting software integrations.
- Mobile applications.
- Customer payment portals.
- Automated customer messaging.
- AI-based matching.
- Complex enterprise approval workflows.
- Automated tax filing or eTIMS integration.

These features may be considered after the initial release is tested.

---

# 10. Non-Functional Requirements

## 10.1 Security

- Passwords must be securely hashed.
- Authentication sessions must be protected.
- Business-level access control must be enforced server-side.
- Sensitive configuration must not be committed to source control.
- Uploaded files must be validated.
- File access must be restricted to authorised users.
- Application logs must not expose credentials or unnecessary sensitive financial information.

## 10.2 Reliability

- Failed imports must be recoverable.
- Duplicate submissions must be handled safely.
- Financial operations must use database transactions where necessary.
- Database constraints must protect important relationships.
- Backups and restoration procedures must be documented.

## 10.3 Usability

- The interface must be usable on desktop and mobile browser sizes.
- Import errors must be understandable.
- Reconciliation decisions must be explainable.
- Important actions must provide clear feedback.
- Users must be able to identify the current client business at all times.

## 10.4 Performance

The initial application should comfortably support realistic small-business and accountant workloads.

Performance targets will be established using a synthetic dataset during testing rather than assumed without measurement.

## 10.5 Privacy and Compliance

The product must be designed with Kenya's Data Protection Act, 2019 and applicable data protection requirements in mind.

Before handling real customer data commercially, the product's data controller/processor roles, registration obligations, retention policy, security controls and contractual responsibilities must be assessed.

Synthetic data will be used throughout development and demonstrations.

---

# 11. MVP Acceptance Criteria

The first release is not complete merely because the dashboard looks finished.

A successful MVP must demonstrate this complete workflow:

1. An accountant creates an account.
2. The accountant creates a workspace.
3. The accountant creates at least two client businesses.
4. Each business has its own payment account.
5. The accountant imports an M-Pesa statement into one business.
6. The accountant imports invoices into that business.
7. The application validates and normalizes the records.
8. The accountant runs reconciliation.
9. The application automatically identifies only sufficiently reliable matches.
10. The application identifies ambiguous and unmatched records.
11. The accountant resolves exceptions manually.
12. Partial payments are correctly reflected in invoice balances.
13. The application records the reconciliation decisions.
14. The accountant exports a reconciliation report.
15. Attempts to access another business's records without permission are rejected.

The application must also demonstrate that re-importing the same statement does not silently duplicate financial transactions.

---

# 12. Assumptions and Unvalidated Questions

The following are product assumptions, not established facts.

1. Accountants and bookkeepers experience enough repeated reconciliation work to justify a dedicated tool.
2. Managing several client businesses in one workspace is a meaningful advantage over existing tools.
3. CSV/XLSX imports are sufficient to deliver initial value.
4. Accountants can obtain usable M-Pesa statements and invoice exports from their clients.
5. Users will trust a tool that processes financial records locally or through a suitably secured hosted service.
6. Accountants are willing to pay for time saved and better exception visibility.

Questions requiring validation:

- Which statement formats do prospective users actually receive?
- How often do accountants reconcile M-Pesa records?
- Which businesses produce the most difficult reconciliation workloads?
- How are Till payments currently identified when account references are absent?
- What existing tools do accountants already use?
- What is the real time cost of reconciliation?
- Would accountants use a multi-client workspace?
- What pricing would they consider reasonable?

These questions should be investigated through interviews and pilot usage before making commercial claims.

---

# 13. Product Success Measures

Initial success should be evaluated through:

- Percentage of imported transactions successfully normalized.
- Percentage of transactions matched automatically.
- Percentage requiring manual review.
- Accuracy of automatic matches.
- Time required to complete a reconciliation.
- Number of unresolved exceptions.
- Frequency of duplicate-import incidents.
- Number of businesses managed per accountant.
- User feedback from pilot accountants.

Automatic match rate must never be optimised at the expense of matching accuracy.

---

# 14. Future Expansion

Potential future capabilities:

**Payment sources**
- Bank statements.
- Additional payment providers.
- Live Daraja integration.

**Accounting**
- Accounting software integrations.
- Tax-related exports.
- More advanced month-end workflows.

**Automation**
- Configurable matching rules.
- Scheduled imports.
- Notifications.
- More advanced anomaly detection.

**Business access**
- Direct business-owner accounts.
- Accountant-client collaboration.
- More granular permissions.

These capabilities must not complicate the initial release unnecessarily.

---

# 15. Definition of Done

The product specification is approved when:

- The initial user and product positioning are agreed.
- MVP inclusions and exclusions are agreed.
- Core workflows are understood.
- Financial integrity rules are agreed.
- Matching behaviour is sufficiently defined.
- Unvalidated assumptions are explicitly documented.
- The acceptance criteria are agreed.

**Next document:** ARCHITECTURE.md

**Next milestone:** Define the application modules, their boundaries, permitted dependencies, internal interfaces and data flows.

No implementation should begin until the design documents have been reviewed and approved.
