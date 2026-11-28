# PesaRecon

**An accountant-first payment reconciliation workspace for Kenyan businesses.**

PesaRecon helps accountants and bookkeepers reconcile M-Pesa payments against business invoices, identify discrepancies, and maintain traceable financial records across multiple client businesses.

> **Development status:** Foundation integration. Product workflows are not yet implemented and the system is not production-ready.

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

PesaRecon aims to make these discrepancies easier to identify and resolve.

## 2. Product Approach

PesaRecon is designed primarily for accountants and bookkeepers managing multiple client businesses.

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
| CSV processing | Papa Parse |
| XLSX processing | ExcelJS |
| Unit testing | Vitest |
| E2E testing | Playwright (planned; not configured yet) |
| API testing | Fastify inject |

## 5. Architecture

PesaRecon uses a modular monolith architecture.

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
pesarecon/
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

The repository does not currently include a Docker Compose configuration.
PostgreSQL may be run locally or in a separately managed Docker container.

Node.js and pnpm requirements are declared in the root package manifest.
PostgreSQL is required for API readiness and database integration tests.

## 8. Installation

Follow these steps to set up the current workspace.

### 8.1 Clone the Repository

```bash
git clone https://github.com/yeske12345/pesarecon.git
cd pesarecon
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

### 8.4 Start PostgreSQL

Start PostgreSQL separately and set `DATABASE_URL` in `.env` to the local
database. The example file provides development-only local defaults. The
application itself does not require Docker.

### 8.5 Run Database Migrations

```bash
DATABASE_URL=postgresql://user:password@localhost:5432/pesarecon_dev pnpm db:migrate
```

Replace the example connection string with your local PostgreSQL URL. The
migration command reads `DATABASE_URL` from the process environment; it does
not load `.env` itself.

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
| `pnpm db:migrate` | Apply database migrations |
| `pnpm db:generate` | Generate database migrations |
| `pnpm db:studio` | Open Drizzle Studio |

The database integration tests require `DATABASE_URL`; without it, those tests
are skipped. Playwright end-to-end testing is planned but is not configured yet.

## 10. Financial Integrity Principles

PesaRecon handles financial records, so the following principles are mandatory:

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
- Private file storage.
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
| `README.md` | Project overview and development setup |

## 14. Development Roadmap

| Milestone | Objective |
|---|---|
| M0 | Repository and development environment |
| M1 | Shared foundation and database |
| M2 | Authentication and workspace management |
| M3 | Businesses and payment accounts |
| M4 | Statement and invoice imports |
| M5 | Reconciliation engine |
| M6 | Exceptions and financial operations |
| M7 | Dashboard, reports and exports |
| M8 | Hardening and MVP readiness |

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
- Whether PesaRecon solves a sufficiently valuable problem.
- Whether they would use or pay for it.

Commercial assumptions must be validated rather than treated as established facts.

## 16. Current Status

**Stage:** M0.4 frontend testing and M0.5 foundation integration complete;
workspace stabilization checks pass.

The frontend foundation and backend API/database foundation are integrated.
The frontend test suite is included in workspace-wide tests. Build, typecheck,
database migration, API health/readiness and frontend rendering have been
verified locally.
Authentication, imports, reconciliation, financial operations and reporting
remain unimplemented.

**Next milestone:** Proceed to M1 shared foundation acceptance. The application
is not production-ready and its displayed financial data remains synthetic.

---

## 17. Project Philosophy

PesaRecon should be:

- Financially reliable.
- Understandable.
- Traceable.
- Practical for accountants.
- Affordable to operate.
- Simple enough to maintain as a small development project.

The objective is not to build the largest reconciliation platform.

It is to build a focused tool that solves a real reconciliation problem correctly.