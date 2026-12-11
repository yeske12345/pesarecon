# Ujumu

**An accountant-first payment reconciliation workspace for Kenyan businesses.**

Ujumu helps accountants and bookkeepers reconcile M-Pesa payments against business invoices, identify discrepancies, and maintain traceable financial records across multiple client businesses.

> **Development status:** The local development build includes the Band 1–5 accountant workflows and a recurring-invoice draft workflow. Production hardening, real-client acceptance and external provider gates remain. It is not deployed or approved for external client data.

---

## 1. The Problem

Businesses receive payments through M-Pesa, but matching those payments against invoices can involve repetitive manual work.

Common problems include:

- Payments without clear invoice references.
- Partial payments.
- Multiple payments against one invoice.
- Overpayments.
- Duplicate transaction records.
- Reversed or refunded transactions.
- Unmatched payments and outstanding invoices.

Ujumu aims to make these discrepancies easier to identify and resolve.

## 2. Product Approach

Ujumu is designed primarily for accountants and bookkeepers managing multiple client businesses.

Its core workflow:

1. Create a workspace.
2. Add client businesses.
3. Configure their payment accounts.
4. Import M-Pesa statements.
5. Import invoice records.
6. Run reconciliation.
7. Review proposed matches.
8. Resolve exceptions.
9. Export reconciliation reports.

The system prioritises financial accuracy and human review over aggressive automatic matching.

## 3. MVP Scope

### Included

- User authentication.
- Multi-client workspace management.
- Business management.
- Payment account management.
- CSV and XLSX statement imports.
- CSV and XLSX invoice imports.
- Recurring invoice templates with monthly, quarterly and annual cadences; manually generated idempotent drafts; explicit human issuance.
- Column mapping and validation.
- Duplicate detection.
- Transaction normalisation.
- Invoice management.
- Deterministic reconciliation.
- Candidate match suggestions.
- Partial payment allocations.
- Overpayment handling.
- Allocation reversals.
- Exception management.
- Audit history.
- Dashboard and reports.
- CSV and XLSX exports.

### Excluded from Initial MVP

- Live Daraja API integration.
- STK Push.
- PDF statement extraction.
- OCR.
- Bank reconciliation.
- Accounting software integrations.
- Customer portal.
- Mobile application.
- AI-based matching.
- eTIMS integration.

These features may be evaluated after the initial product is validated.

## 4. Technology Stack

| Layer | Technology |
|---|---|
| Frontend | React |
| Build tool | Vite |
| Language | TypeScript |
| Styling | Tailwind CSS |
| UI components | shadcn/ui |
| Routing | React Router |
| Server state | TanStack Query |
| Forms | React Hook Form |
| Backend | Node.js |
| API framework | Fastify |
| Validation | Zod |
| ORM | Drizzle ORM |
| Database | PostgreSQL |
| Package manager | pnpm |
| CSV processing | csv-parse |
| XLSX processing | ExcelJS |
| Unit testing | Vitest |
| Browser smoke | Chrome DevTools Protocol script (local production-build and responsive checks) |
| API testing | Fastify inject |

## 5. Architecture

Ujumu uses a modular monolith architecture.

The application consists of:

- One React frontend.
- One Fastify backend.
- One PostgreSQL database.
- Shared TypeScript packages.
- A separate pure reconciliation logic package.

Business logic is organised into modules rather than separate microservices.

This keeps development and deployment manageable while preserving clear boundaries between application responsibilities.

See `docs/ARCHITECTURE.md` for the complete architecture.

## 6. Repository Structure

```text
ujumu/
├── apps/
│   ├── web/
│   └── api/
│
├── packages/
│   ├── shared/
│   ├── database/
│   └── reconciliation/
│
├── docs/
│   ├── PRODUCT_SPEC.md
│   ├── ARCHITECTURE.md
│   ├── DATABASE_DESIGN.docx
│   ├── TEST_PLAN.md
│   └── QA_TRACKER.md
│
├── tests/
│   └── fixtures/
│
├── .env.example
├── .gitignore
├── package.json
├── pnpm-workspace.yaml
├── pnpm-lock.yaml
└── README.md
```

The actual structure may evolve through documented architectural decisions.

## 7. Prerequisites

Development requires:

- Linux, macOS, or Windows with a supported development environment.
- Node.js 20 or later.
- pnpm 9 or later (the repository pins pnpm 12.23.0).
- PostgreSQL.
- Git.

PostgreSQL can be run locally or through the included Docker Compose configuration.
The Compose service persists its development data in a named Docker volume.

Node.js and pnpm requirements are declared in the root package manifest.
PostgreSQL is required for API readiness and database integration tests.

## 8. Installation

Follow these steps to set up the current workspace.

### 8.1 Clone the Repository

```bash
git clone https://github.com/yeske12345/pesarecon.git ujumu
cd ujumu
```

### 8.2 Install Dependencies

```bash
pnpm install
```

### 8.3 Configure Environment Variables

```bash
cp .env.example .env
```

Populate the required development configuration.

Never commit `.env` or real credentials.

### 8.4 Configure PostgreSQL

The example environment file contains development-only credentials for the
included Compose database. To use an existing PostgreSQL server instead, update
`DATABASE_URL` in `.env` to point to that server. The application does not
require Docker when PostgreSQL is managed separately.

### 8.5 Start PostgreSQL and Run Migrations

With Docker Compose, start the local PostgreSQL service:

```bash
pnpm db:up
```

The default local connection is documented in `.env.example`. Apply migrations
using that URL:

```bash
DATABASE_URL=postgresql://ujumu:ujumu@localhost:5432/ujumu_dev pnpm db:migrate
```

The migration command reads `DATABASE_URL` from the process environment; it
does not load `.env` itself. Stop the database without deleting its data with
`pnpm db:down`. The named volume is retained.

### 8.6 Start Development Servers

```bash
pnpm dev
```

This starts the frontend. Start the API separately in another terminal:

```bash
pnpm dev:api
```

The API liveness endpoint is available at `http://localhost:4000/api/v1/health`.
The readiness endpoint reports database availability at
`http://localhost:4000/api/v1/health/ready`.

## 9. Development Commands

The configured root commands are:

| Command | Purpose |
|---|---|
| `pnpm dev` | Start the frontend development server |
| `pnpm dev:api` | Start the API development server |
| `pnpm build` | Build applications and packages |
| `pnpm build:api` | Build the API and its workspace dependencies |
| `pnpm build:web` | Build shared contracts and the frontend |
| `pnpm typecheck` | Run TypeScript checks |
| `pnpm lint` | Run package lint scripts (currently informational stubs) |
| `pnpm test` | Run unit and integration tests |
| `pnpm db:check` | Check Drizzle migration history |
| `pnpm db:up` | Start local PostgreSQL using Docker Compose |
| `pnpm db:down` | Stop local PostgreSQL without deleting its data |
| `pnpm db:migrate` | Apply database migrations |
| `pnpm db:generate` | Generate database migrations |
| `pnpm db:studio` | Open Drizzle Studio |
| `pnpm demo:seed` | Create/update the local synthetic multi-business workspace |
| `pnpm e2e:smoke` | Run the Chrome responsive/accessibility/navigation smoke test |
| `pnpm e2e:financial` | Run the full synthetic financial acceptance journey against a local API |

The database integration tests require `DATABASE_URL`; without it, those tests are skipped. Use the local Compose service and set `DATABASE_URL` when running the full suite. The root `pnpm test` command runs workspace test jobs sequentially to avoid resource contention on modest developer machines. GitHub Actions runs the suite against PostgreSQL 16.

For a populated local walkthrough, start the API and database, then run `pnpm demo:seed`. The end-to-end financial acceptance journey can be run with `pnpm e2e:financial`; it creates a new, isolated synthetic business and exercises imports, reconciliation, partial/split allocations, overpayment review, imported reversal linking, allocation reversal and tenant-scoped reporting. The local demo login is stored in `.demo-credentials.json` (git-ignored, owner-only permissions). Run `pnpm e2e:smoke` to launch headless Chrome and check the local UI at mobile and desktop sizes. To smoke-test the production build, run `pnpm build:web`, start `pnpm --filter @ujumu/web preview -- --host 127.0.0.1 --port 4173`, then run `UJUMU_E2E_ORIGIN=http://localhost:4173 pnpm e2e:smoke`. Chrome/Chromium is required.

## 10. Financial Integrity Principles

Ujumu handles financial records, so the following principles are mandatory:

1. Monetary values use integer minor units.
2. Original imported records are preserved.
3. Transactions and invoices remain separate.
4. Allocations explicitly link payments to invoices.
5. Partial payments are supported.
6. Overpayments are preserved as unallocated amounts.
7. Reversals preserve original history.
8. Ambiguous matches require human review.
9. Financial operations are transaction-safe.
10. Business data is isolated and access-controlled.

The application must prefer an unresolved transaction over an incorrect financial match.

## 11. Security and Privacy

Security considerations include:

- Password hashing.
- Server-managed sessions.
- Secure cookie configuration.
- Business-level authorisation.
- Cross-business data isolation.
- File upload validation.
- Private file storage with generated filenames and restrictive file permissions.
- File size, row, column and XLSX archive expansion limits.
- SHA-256 file hashing and business-scoped duplicate protection.
- Sensitive data minimisation.
- Structured logging without unnecessary financial or personal information.
- Backup and restoration procedures.

Kenyan data protection requirements must be assessed before handling real client data.

Development and testing should use synthetic records.

## 12. Testing

Testing is a core development requirement.

Run the relevant tests whenever functionality changes.

Important test areas include:

- Reconciliation accuracy.
- Duplicate detection.
- Allocation limits.
- Partial payments.
- Overpayments.
- Reversals.
- Import validation.
- Business isolation.
- Concurrent financial operations.
- Audit history.
- Export accuracy.

See `docs/TEST_PLAN.md` for detailed test cases.

See `docs/QA_TRACKER.md` for implementation progress and milestone acceptance.

## 13. Documentation

| Document | Purpose |
|---|---|
| `PRODUCT_SPEC.md` | Product requirements and scope |
| `ARCHITECTURE.md` | Application architecture and module boundaries |
| `DATABASE_DESIGN.docx` | Database entities and financial integrity |
| `TEST_PLAN.md` | Testing strategy and acceptance scenarios |
| `QA_TRACKER.md` | Milestone and defect tracking |
| `REPORT_EXPORTS.md` | Report export endpoint, date semantics and safety controls |
| `SAMPLE_DATA.md` | Synthetic statement and invoice sample files and local sample workspace |
| `ACCOUNTANT_QUICKSTART.md` | Accountant workflow guide |
| `SECURITY_AND_RELEASE_RUNBOOK.md` | Security controls, backup/restore and controlled beta release gates |
| `README.md` | Project overview and development setup |

## 14. Development Roadmap

| Milestone | Objective |
|---|---|
| B0 | Baseline audit and beta plan |
| B1 | Development and test foundation |
| B2 | Identity, sessions and workspace |
| B3 | Client businesses and payment accounts |
| B4 | M-Pesa statement imports |
| B5 | Customers and invoices |
| B6 | Deterministic reconciliation |
| B7 | Allocations, reversals and review |
| B8 | Complete accountant frontend |
| B9 | Reports and pilot usability |
| B10 | Security and controlled beta release |

Implementation follows the milestone sequence in `docs/QA_TRACKER.md`.

## 15. Product Validation

The initial product is a hypothesis, not a proven commercial opportunity.

Before investing heavily in deployment and commercial features, the project should be tested with real accountants and bookkeepers.

Validation should investigate:

- Their current reconciliation workflow.
- The actual time spent reconciling payments.
- Statement formats they receive.
- Existing tools and workarounds.
- Their biggest reconciliation problems.
- Whether Ujumu solves a sufficiently valuable problem.
- Whether they would use or pay for it.

Commercial assumptions must be validated rather than treated as established facts.

## 16. Current Status

**Stage:** Band 1–5 accountant workflows and recurring invoice draft generation are implemented locally; security, operational and pilot-release gates remain.

Recurring invoice drafts are never automatically issued, emailed, allocated or posted. Each occurrence is uniquely bound to its template and date, uses calendar-safe month-end cadence and remains excluded from receivables and reconciliation until an authorised user explicitly issues it.

The accountant workflow is API-backed across workspace/business management, payment accounts, statement and invoice imports, transactions, customers/invoices, recurring invoice templates and reviewed draft generation, deterministic reconciliation, manual allocations, imported-reversal linking, allocation reversals and exception review, dashboard and reports. Original uploads and source-row provenance are preserved. CSV/XLSX exports cover reconciliation summaries, outstanding invoices, unallocated payments and audit activity with server-derived balances, inclusive date filters, masked payer phones, formula-injection protection and a 50,000-row ceiling. See `docs/REPORT_EXPORTS.md` and `docs/ACCOUNTANT_QUICKSTART.md`.

Band 1 (uncommitted working-tree work on `beta-build`) adds: workspace-branded PDF reports (practice name, accent colour and footer — no remote logo fetching); Practice HQ activity and server-side portfolio analytics with CSV export; business-scoped customer aliases and evidence-only reference normalisation; per-business reconciliation settings with per-run snapshots; bulk exception resolution and bulk acceptance of high-confidence exact-reference proposals with durable idempotency and per-record outcomes; and persisted reconciliation schedules with timezone-aware next-run calculation and explicit Run now. Automatic schedule execution is not active — no background worker is registered — and each schedule run is recorded with its outcome. See `docs/REPORT_EXPORTS.md`.

A repeatable local seed command creates two synthetic businesses, separate payment accounts, six invoices, four imported M-Pesa transactions, one duplicate receipt, two partial manual allocations and a current reconciliation run. The production-build smoke accepts one exact-reference proposal into a real allocation and leaves another for review. A production-build Chrome smoke test passed 19 mobile/desktop navigation, allocation-dialog, imported-reversal-linking, reversal-dialog, exact-reference proposal-allocation, overflow and accessibility checks. The mobile Sign out accessible-name issue found by that test was fixed. Vendor chunking reduced the main app entry to 39.03 kB (8.06 kB gzip); the largest vendor chunk is 436.82 kB (131.61 kB gzip), with no Vite chunk-size warning.

Database and private-upload backup/restore were rehearsed locally: a custom-format PostgreSQL dump restored into a fresh database, and all three uploaded originals were extracted and compared byte-for-byte. A workspace timestamp serialization bug found while seeding was fixed and covered by a PostgreSQL integration assertion.

The synthetic API financial acceptance journey passes 18 checks across imports, reconciliation, partial/split allocations, overpayment handling, imported reversals and allocation reversals. The browser smoke passes 19 checks and exercises the key dialogs plus an exact-reference proposal allocation. Full browser automation of every partial/split/reversal form submission remains a B10 gate. The local code-level security review, global CSRF guard, dependency remediation and both production/full dependency audits are complete; audits report no known vulnerabilities. Independent security review, production TLS/secrets/monitoring, remote CI on the release branch and pilot data/privacy sign-off are still outstanding. Latest post-recurring-invoice local verification: 485 automated tests passed across 122 test files with zero failures/skips; workspace typecheck, production build, migration check, lint and diff checks passed; browser smoke 21/21; API financial acceptance 18/18; desktop and mobile financial browser acceptance 19/19 each. Exact evidence is recorded in docs/QA/MASTER_QA_PLAN.md. These are local synthetic-data checks, not production or real-client approval.

---

## 17. Project Philosophy

Ujumu should be:

- Financially reliable.
- Understandable.
- Traceable.
- Practical for accountants.
- Affordable to operate.
- Simple enough to maintain as a small development project.

The objective is not to build the largest reconciliation platform.

It is to build a focused tool that solves a real reconciliation problem correctly.