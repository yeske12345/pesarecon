# PesaRecon
## Architecture Design

**Document:** ARCHITECTURE.md  
**Version:** 0.1  
**Status:** Draft for review  
**Architecture:** Modular monolith  
**Primary language:** TypeScript  
**Runtime:** Node.js

---

# 1. Architectural Overview

PesaRecon will use a modular monolith architecture.

The application will consist of:

- One React frontend.
- One Fastify backend.
- One PostgreSQL database.
- Several internally separated business modules.
- Shared TypeScript packages for common contracts and independent business logic.

The application will initially be deployed as one web application and one API service, backed by one PostgreSQL instance.

The architecture must allow individual modules to evolve without requiring the application to be split into microservices.

## 1.1 Architectural Goals

1. Clear separation of responsibilities.
2. Strong business-data isolation.
3. Independently testable business logic.
4. Reliable financial operations.
5. Predictable module dependencies.
6. Straightforward local development.
7. Minimal operational complexity.
8. Room for future payment providers and accounting integrations.

## 1.2 Deliberate Non-Goals

The initial architecture will not include:

- Microservices.
- Distributed messaging infrastructure.
- Kubernetes.
- Redis.
- Multiple databases.
- Separate deployment per module.
- Event sourcing.
- CQRS infrastructure.
- AI processing services.

These technologies may be evaluated later if actual requirements justify them.

---

# 2. Technology Stack

## 2.1 Frontend

| Technology | Responsibility |
|---|---|
| React | UI framework |
| Vite | Development and build tooling |
| TypeScript | Static typing |
| Tailwind CSS | Styling |
| shadcn/ui | Reusable interface components |
| TanStack Query | Server-state management |
| React Router | Client-side navigation |
| React Hook Form | Form management |
| Zod | Input validation |

## 2.2 Backend

| Technology | Responsibility |
|---|---|
| Node.js | Runtime |
| Fastify | HTTP server |
| TypeScript | Application language |
| Zod | Request validation |
| Drizzle ORM | Database access |
| Pino | Structured logging |

## 2.3 Database

PostgreSQL will be the primary persistent data store.

Drizzle ORM will provide:

- Schema definitions.
- Migrations.
- Typed queries.
- Transaction support.

Database constraints will enforce important relationships and financial invariants wherever practical.

## 2.4 File Processing

| Technology | Responsibility |
|---|---|
| Fastify multipart | File uploads |
| Papa Parse or equivalent | CSV parsing |
| ExcelJS | XLSX processing |

File parsing and normalization will be separate from financial matching.

## 2.5 Testing

| Technology | Responsibility |
|---|---|
| Vitest | Unit and package tests |
| Fastify inject | API integration tests |
| Playwright | Browser workflow tests |

---

# 3. High-Level System Architecture

```mermaid
flowchart TB
    U[Accountant / Workspace Member]
    WEB[React Web Application]
    API[Fastify REST API]

    U --> WEB
    WEB --> API

    subgraph Backend["Backend Modules"]
        ID[Identity & Access]
        WS[Workspaces & Businesses]
        IMP[Imports]
        TX[Transactions]
        INV[Invoices]
        REC[Reconciliation]
        EX[Exceptions]
        REP[Reporting & Audit]
    end

    API --> ID
    API --> WS
    API --> IMP
    API --> TX
    API --> INV
    API --> REC
    API --> EX
    API --> REP

    IMP --> TX
    REC --> TX
    REC --> INV
    REC --> EX
    EX --> REP
    IMP --> REP
    REC --> REP

    DB[(PostgreSQL)]

    ID --> DB
    WS --> DB
    IMP --> DB
    TX --> DB
    INV --> DB
    REC --> DB
    EX --> DB
    REP --> DB

    ENGINE[Independent Reconciliation Package]
    REC --> ENGINE
```

The diagram describes logical ownership and interactions, not separate processes.

All backend modules run within the same Fastify application.

---

# 4. Repository Structure

```text
pesarecon/
│
├── apps/
│   ├── web/
│   │   ├── src/
│   │   │   ├── app/
│   │   │   ├── components/
│   │   │   ├── features/
│   │   │   │   ├── dashboard/
│   │   │   │   ├── businesses/
│   │   │   │   ├── imports/
│   │   │   │   ├── invoices/
│   │   │   │   ├── transactions/
│   │   │   │   ├── reconciliation/
│   │   │   │   ├── exceptions/
│   │   │   │   └── reports/
│   │   │   ├── hooks/
│   │   │   ├── lib/
│   │   │   └── main.tsx
│   │   └── package.json
│   │
│   └── api/
│       ├── src/
│       │   ├── modules/
│       │   │   ├── identity/
│       │   │   ├── workspaces/
│       │   │   ├── businesses/
│       │   │   ├── payment-accounts/
│       │   │   ├── imports/
│       │   │   ├── transactions/
│       │   │   ├── invoices/
│       │   │   ├── reconciliation/
│       │   │   ├── exceptions/
│       │   │   ├── reporting/
│       │   │   └── audit/
│       │   ├── plugins/
│       │   ├── middleware/
│       │   ├── infrastructure/
│       │   ├── config/
│       │   ├── app.ts
│       │   └── server.ts
│       └── package.json
│
├── packages/
│   ├── database/
│   │   ├── src/
│   │   │   ├── schema/
│   │   │   ├── migrations/
│   │   │   ├── client.ts
│   │   │   └── index.ts
│   │   └── package.json
│   │
│   ├── shared/
│   │   ├── src/
│   │   │   ├── contracts/
│   │   │   ├── schemas/
│   │   │   ├── enums/
│   │   │   └── index.ts
│   │   └── package.json
│   │
│   └── reconciliation/
│       ├── src/
│       │   ├── matching/
│       │   ├── allocation/
│       │   ├── candidates/
│       │   ├── rules/
│       │   ├── types/
│       │   └── index.ts
│       └── package.json
│
├── docs/
├── tests/
│   └── fixtures/
│
├── docker-compose.yml
├── pnpm-workspace.yaml
├── package.json
├── pnpm-lock.yaml
├── .env.example
├── .gitignore
├── QA_TRACKER.md
└── README.md
```

This is the intended logical structure. Implementation may introduce small supporting files, but new top-level modules or packages require architectural justification.

---

# 5. Module Responsibilities

## 5.1 Identity

Owns:

- User registration.
- Authentication.
- Session management.
- Password security.
- User account lifecycle.

Does not own:

- Client business records.
- Financial transactions.
- Invoice allocation.

## 5.2 Workspaces and Businesses

Owns:

- Accountant workspaces.
- Workspace memberships.
- Client businesses.
- Business memberships.
- Business profile information.

It determines which users can access which businesses.

## 5.3 Payment Accounts

Owns:

- Payment account records.
- Account types.
- Account identifiers.
- Business-to-payment-account relationships.

It does not process actual payments.

## 5.4 Imports

Owns:

- Uploaded files.
- Import batches.
- Column mapping.
- Source format detection.
- Parsing.
- Validation.
- Import processing state.
- Import summaries.

It converts external file formats into validated import records.

It does not perform financial matching.

## 5.5 Transactions

Owns:

- Original imported transaction records.
- Normalized transactions.
- Transaction identity.
- Duplicate detection.
- Transaction classification.
- Transaction provenance.

It does not decide which invoice a transaction pays.

## 5.6 Invoices

Owns:

- Invoice records.
- Invoice identifiers.
- Customer associations.
- Amount due.
- Invoice dates.
- Invoice status.

Current outstanding balances must be derived from valid allocations and adjustments, not maintained through unrelated manual updates.

## 5.7 Reconciliation

Owns:

- Reconciliation runs.
- Matching orchestration.
- Candidate evaluation.
- Matching explanations.
- Allocation creation requests.
- Reconciliation results.

It uses the independent reconciliation package to evaluate transactions and invoices.

It does not parse uploaded files or render user interfaces.

## 5.8 Exceptions

Owns:

- Unmatched payment review.
- Ambiguous candidate review.
- Overpayment review.
- Manual resolution.
- Allocation corrections.
- Exception resolution history.

It must not bypass reconciliation and financial integrity rules when applying manual decisions.

## 5.9 Reporting and Audit

Owns:

- Reconciliation summaries.
- Business-level reports.
- Export generation.
- Audit history.
- Important application activity records.

Audit records are append-only from the application's perspective.

---

# 6. Module Dependency Rules

These rules are mandatory.

## 6.1 Allowed Dependencies

- Frontend features may consume API contracts.
- API modules may call other modules through defined public interfaces.
- Backend modules may use the database package.
- Backend modules may use shared contracts.
- Reconciliation orchestration may use the reconciliation package.
- Import processing may produce normalized transaction inputs for the transaction module.
- Reporting may query approved reporting interfaces or read-only projections.

## 6.2 Forbidden Dependencies

- Frontend code must never access the database directly.
- The reconciliation package must never import Fastify, Drizzle or React.
- Import parsers must never allocate payments to invoices.
- Transactions must not directly modify invoice balances.
- UI components must not implement financial matching rules.
- Modules must not import another module's private implementation files.
- Modules must not bypass authorisation checks by querying another module's tables directly.

## 6.3 Public Module Interfaces

Each module exposes a small public interface.

For example:

```ts
interface TransactionService {
  getById(
    businessId: string,
    transactionId: string
  ): Promise<Transaction | null>;

  listEligibleForReconciliation(
    businessId: string,
    filters: TransactionFilters
  ): Promise<Transaction[]>;
}
```

The example illustrates the interface style. Final method signatures will be defined during implementation.

Business-scoped identifiers must be explicit in operations involving client data.

---

# 7. Reconciliation Package Architecture

The reconciliation package is independent of application infrastructure.

It receives validated, normalized input and produces explainable matching results.

## 7.1 Internal Components

**Matching**
- Evaluates possible transaction-to-invoice relationships.
- Applies deterministic matching rules.
- Produces match outcomes.

**Candidates**
- Identifies possible matches.
- Ranks candidates using available evidence.
- Preserves reasons for suggestions.

**Rules**
- Exact receipt matching.
- Exact reference matching.
- Combined evidence matching.
- Ambiguity handling.

**Allocation**
- Validates proposed allocation amounts.
- Handles partial payment scenarios.
- Supports allocation across multiple invoices.
- Detects over-allocation.

## 7.2 Input and Output

Input:

- Eligible transactions.
- Eligible invoices.
- Relevant matching configuration.

Output:

- Confirmed match proposals.
- Suggested candidates.
- Unmatched transactions.
- Unpaid invoices.
- Matching explanations.
- Proposed allocations.

The package must not persist records or perform database operations.

The backend decides whether proposals can be committed using transaction-safe database operations.

## 7.3 Deterministic Behaviour

Given the same input and configuration, the package should produce the same results.

Tests must cover:

- Exact receipt matches.
- Exact reference matches.
- Ambiguous candidates.
- Missing payer references.
- Amount mismatches.
- Partial payments.
- Overpayments.
- Duplicate records.
- Reversal-related cases.

---

# 8. Data Flow

## 8.1 Statement Import

```mermaid
flowchart TD
    A[User uploads statement]
    B[Create import batch]
    C[Validate file]
    D[Parse CSV or XLSX]
    E[Map source columns]
    F[Preview records]
    G{User confirms?}
    H[Normalize records]
    I[Detect duplicates]
    J[Persist valid records]
    K[Generate import summary]

    A --> B --> C --> D --> E --> F --> G
    G -->|No| K
    G -->|Yes| H --> I --> J --> K
```

The import batch retains its processing state and source information.

Rejected rows must be reported rather than silently discarded.

## 8.2 Reconciliation

```mermaid
flowchart TD
    A[Select business and period]
    B[Load eligible transactions]
    C[Load eligible invoices]
    D[Run matching engine]
    E[Generate match proposals]
    F{Proposal sufficiently reliable?}
    G[Commit automatic allocation]
    H[Send to exception review]
    I[Update reconciliation results]
    J[Record audit events]

    A --> B --> C --> D --> E --> F
    F -->|Yes| G --> I
    F -->|No| H --> I
    I --> J
```

The matching engine proposes outcomes. The backend validates and commits them.

Financial writes must be protected against concurrent requests and duplicate execution.

## 8.3 Exception Resolution

```mermaid
flowchart TD
    A[Accountant opens exception]
    B[Review transaction and invoice]
    C{Valid allocation?}
    D[Reject action with explanation]
    E[Create allocation]
    F[Record user decision]
    G[Update exception status]

    A --> B --> C
    C -->|No| D
    C -->|Yes| E --> F --> G
```

Manual decisions must follow the same financial validation rules as automatic decisions.

---

# 9. Database and Transaction Boundaries

The database package owns the schema, migrations and database connection.

Business modules own their database operations.

## 9.1 Database Access

- Use Drizzle for typed queries.
- Use PostgreSQL constraints for important relationships.
- Use database transactions for related financial writes.
- Keep migrations version-controlled.
- Never modify production schema manually without a migration.

## 9.2 Financial Transaction Boundaries

The following operations require transaction-safe execution:

- Creating payment allocations.
- Reversing or correcting allocations.
- Confirming an import.
- Applying reconciliation results.
- Updating exception resolution state.

An allocation operation must verify that the transaction and invoice belong to the same business and that sufficient unallocated and outstanding balances remain.

Concurrency must not allow two simultaneous operations to allocate the same available funds.

## 9.3 Business Isolation

Every business-scoped query must use an authorised business context.

The application must not trust a business ID supplied by the browser without verifying the user's membership.

Cross-business relationships must be prevented through application validation and appropriate database constraints.

---

# 10. API Architecture

The backend exposes a versioned REST API.

Initial prefix:

`/api/v1`

Logical route groups:

| Route group | Responsibility |
|---|---|
| `/auth` | Registration, login and sessions |
| `/workspaces` | Workspace management |
| `/businesses` | Client business management |
| `/payment-accounts` | Payment account management |
| `/imports` | Uploads, previews and import confirmation |
| `/transactions` | Transaction search and details |
| `/invoices` | Invoice management |
| `/reconciliation` | Reconciliation runs and results |
| `/exceptions` | Review and resolution |
| `/reports` | Summaries and exports |

All request payloads must be validated.

All business-scoped routes must enforce authentication and authorisation.

The final API contract will be documented separately in `API_CONTRACT.md` if the API surface grows sufficiently to justify its own document. Until then, route contracts will be maintained alongside module interfaces and shared schemas.

---

# 11. Frontend Architecture

The frontend will use feature-based organisation.

Each feature owns its:

- Pages.
- Components.
- API calls.
- Query hooks.
- Forms.
- Feature-specific types where appropriate.

Shared components belong in a common component directory.

## 11.1 Main Navigation

- Dashboard.
- Businesses.
- Imports.
- Transactions.
- Invoices.
- Reconciliation.
- Exceptions.
- Reports.
- Settings.

Business selection must remain visible and unambiguous throughout business-specific workflows.

## 11.2 Server State

TanStack Query manages data retrieved from the API.

The frontend must not independently calculate authoritative invoice balances or financial allocations.

Any financial summary shown in the UI must be based on server-provided results.

---

# 12. File Storage

The initial implementation will use controlled local or server-side filesystem storage for uploaded files.

Requirements:

- Store files outside publicly accessible static directories.
- Generate internal storage identifiers.
- Never trust original filenames as storage paths.
- Restrict access through authenticated API operations.
- Enforce file-size and file-type limits.
- Preserve the original uploaded file where retention policy requires it.
- Keep file metadata in PostgreSQL.

A storage interface should isolate file operations so object storage can be introduced later without rewriting import logic.

---

# 13. Authentication and Security Architecture

The initial release will use secure server-managed authentication sessions.

Requirements:

- Passwords hashed with an appropriate password-hashing algorithm.
- Session identifiers generated securely.
- Cookies marked HttpOnly and Secure in production.
- Appropriate SameSite settings.
- CSRF protections appropriate to the chosen session architecture.
- Rate limiting for authentication endpoints.
- Server-side authorisation for business access.
- Environment secrets excluded from Git.
- No sensitive financial data in routine application logs.

The exact authentication implementation will be selected during the foundation milestone.

---

# 14. Background Processing

The initial release will process normal imports and reconciliation requests within the API process, using controlled asynchronous execution where appropriate.

Long-running or large workloads may later justify a background worker.

The architecture should isolate processing logic from HTTP request handlers so a worker can be introduced without rewriting business logic.

No external queue infrastructure is required for the first version.

---

# 15. Configuration and Environments

The application will support:

- Local development.
- Automated testing.
- Production deployment.

Configuration must be loaded from environment variables and validated at startup.

An `.env.example` file will document required configuration names without containing secrets.

The database connection, session secrets, allowed origins and file storage directory must be configurable.

---

# 16. Observability and Error Handling

The API will use structured logging.

Errors should:

- Have consistent response structures.
- Avoid leaking internal implementation details.
- Include useful diagnostic context in server logs.
- Preserve traceability through request identifiers.

Important operational events include:

- Authentication failures.
- Import failures.
- Reconciliation failures.
- Database errors.
- Permission denials.

Logs must avoid unnecessary personal and financial information.

---

# 17. Deployment Architecture

Initial deployment:

```mermaid
flowchart TB
    USER[User Browser]
    WEB[React Static Application]
    API[Fastify API]
    FILES[Private File Storage]
    DB[(PostgreSQL)]

    USER --> WEB
    WEB --> API
    API --> FILES
    API --> DB
```

The first deployment should remain simple:

- One application host.
- One PostgreSQL instance.
- One private file storage location.
- Automated database backups.
- Documented restoration procedure.

A single-host deployment is suitable for an initial controlled release, not a claim of production-grade high availability.

---

# 18. Architecture Decision Records

Important decisions must be recorded rather than casually changed.

Initial decisions:

| ID | Decision | Reason |
|---|---|---|
| ADR-001 | Modular monolith | Simpler development and deployment |
| ADR-002 | PostgreSQL | Relational integrity and multi-business data |
| ADR-003 | TypeScript throughout | Shared types and reduced language complexity |
| ADR-004 | Separate reconciliation package | Independent testing of core financial logic |
| ADR-005 | Import-first architecture | No dependency on live payment API access |
| ADR-006 | Server-managed sessions | Centralised authentication and revocation |
| ADR-007 | Private file storage abstraction | Secure uploads and future storage flexibility |

New decisions should record:

- Context.
- Decision.
- Alternatives considered.
- Consequences.
- Date and status.

---

# 19. Architecture Acceptance Criteria

The architecture is approved when:

1. Every backend module has a defined responsibility.
2. Module dependency rules are understood.
3. The reconciliation engine is independent of infrastructure.
4. Business isolation is enforced at the API and database boundaries.
5. Financial writes have defined transaction boundaries.
6. File storage is isolated behind a clear interface.
7. Authentication and authorisation responsibilities are defined.
8. The frontend and backend have a clear contract boundary.
9. The application can run as a modular monolith without external infrastructure beyond PostgreSQL and its runtime dependencies.
10. The architecture supports all P0 product requirements without unnecessary services.

**Next document:** DATABASE_DESIGN.md

The database design will turn the business concepts into actual tables, relationships, constraints, indexes and financial invariants.

No implementation begins until the design documents are approved together.