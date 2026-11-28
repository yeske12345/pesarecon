# PesaRecon

**An accountant-first payment reconciliation workspace for Kenyan businesses.**

PesaRecon helps accountants and bookkeepers reconcile M-Pesa payments against business invoices, identify discrepancies, and maintain traceable financial records across multiple client businesses.

> **Development status:** Pre-development planning. Not yet production-ready.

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
| E2E testing | Playwright |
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

See `ARCHITECTURE.md` for the complete architecture.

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
│   ├── DATABASE_DESIGN.md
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
├── docker-compose.yml
└── README.md
```

The actual structure may evolve through documented architectural decisions.

## 7. Prerequisites

Development requires:

- Linux, macOS, or Windows with a supported development environment.
- Node.js LTS.
- pnpm.
- PostgreSQL.
- Git.

Docker Compose may be used to run PostgreSQL locally.

The application itself should remain runnable without requiring Docker.

Exact supported versions will be pinned during Milestone M0.

## 8. Installation

The following instructions describe the intended setup once the repository and initial application skeleton have been implemented.

### 8.1 Clone the Repository

```bash
git clone <repository-url>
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

If using Docker Compose:

```bash
docker compose up -d postgres
```

Alternatively, connect the application to an existing local PostgreSQL installation.

### 8.5 Run Database Migrations

```bash
pnpm db:migrate
```

### 8.6 Start Development Servers

```bash
pnpm dev
```

The frontend and backend development servers should start according to the configured workspace scripts.

**Note:** These commands become executable once their corresponding scripts and configurations are implemented.

## 9. Development Commands

The intended root commands are:

| Command | Purpose |
|---|---|
| `pnpm dev` | Start development servers |
| `pnpm build` | Build applications and packages |
| `pnpm typecheck` | Run TypeScript checks |
| `pnpm lint` | Run linting |
| `pnpm test` | Run unit and integration tests |
| `pnpm test:e2e` | Run Playwright tests |
| `pnpm db:generate` | Generate database migrations |
| `pnpm db:migrate` | Apply migrations |
| `pnpm db:studio` | Open Drizzle Studio |

Commands will be added as their corresponding functionality is implemented.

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

See `TEST_PLAN.md` for detailed test cases.

See `QA_TRACKER.md` for implementation progress and milestone acceptance.

## 13. Documentation

| Document | Purpose |
|---|---|
| `PRODUCT_SPEC.md` | Product requirements and scope |
| `ARCHITECTURE.md` | Application architecture and module boundaries |
| `DATABASE_DESIGN.md` | Database entities and financial integrity |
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

Implementation follows the milestone sequence in `QA_TRACKER.md`.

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

**Stage:** Pre-development planning.

The six core planning documents have been drafted.

**Next milestone:** M0, repository and development environment setup.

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