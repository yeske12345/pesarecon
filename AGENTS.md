# PesaRecon - Agent Instructions

## 1. Project Mission
PesaRecon is an accountant/bookkeeper-first, multi-client M-Pesa reconciliation platform.
Its purpose is to import payment and invoice records, match transactions reliably,
identify discrepancies, support human review, and produce reconciliation reports.

## 2. Read Before Working
Before making changes, read:
- README.md
- docs/PRODUCT_SPEC.md
- docs/ARCHITECTURE.md
- docs/TEST_PLAN.md
- docs/QA_TRACKER.md
- docs/DATABASE_DESIGN.docx (consult its contents when database work is involved)

These documents define the product and technical decisions.
Do not silently change or contradict them. Raise conflicts for review.

## 3. Agreed Technology Stack
- Monorepo: pnpm workspaces
- Frontend: React, Vite, TypeScript
- UI: Tailwind CSS, shadcn/ui
- Data fetching: TanStack Query
- Routing: React Router
- Forms: React Hook Form
- Backend: Node.js, Fastify, TypeScript, Zod
- Database: PostgreSQL, Drizzle ORM
- Testing: Vitest, Playwright, Fastify inject

## 4. Architecture Rules
- Use a modular monolith.
- Keep one frontend, one backend and one PostgreSQL database.
- Keep business logic separate from UI, API and database code.
- Put reconciliation logic in packages/reconciliation as pure TypeScript.
- Put shared contracts and schemas in packages/shared.
- Keep database schema, migrations and connection code in packages/database.
- Use clear module boundaries and explicit imports.
- Do not introduce microservices.

## 5. Product and Financial Integrity
- Preserve original imported source data.
- Never use floating-point arithmetic for money. Use integer minor units.
- Never silently discard transactions or invoices.
- Prevent duplicate imports.
- Never automatically match ambiguous transactions.
- Exact receipt-code matches take priority.
- Amount, phone and time combinations may suggest candidates but require appropriate validation.
- Support partial payments, multiple payments per invoice, allocations and reversals.
- Keep an auditable history of financial changes.
- Enforce business/workspace data isolation.
- Make financial writes transaction-safe and concurrency-safe.

## 6. Scope Restrictions
Unless explicitly authorised, do not add:
- Live Daraja integration
- PDF/OCR statement extraction
- Bank reconciliation
- AI-based automatic matching
- Accounting integrations
- Mobile applications
- Microservices, Kubernetes or Redis

CSV and XLSX imports are the initial supported formats.

## 7. Development Workflow
- Work only on the task explicitly assigned.
- Inspect existing files before editing them.
- Prefer small, maintainable, production-quality implementations.
- Do not overwrite unrelated work.
- Do not change public interfaces without explaining why.
- Do not install dependencies without a clear need.
- Do not invent requirements or silently make product decisions.
- Report files created/modified, dependencies added, commands run and test results.
- If blocked by a missing decision, explain the issue instead of guessing.

## 8. Frontend Rules
- Use TypeScript throughout.
- Organise code by application features.
- Build reusable, accessible UI components.
- Keep API calls and server state in appropriate service/hooks layers.
- Use TanStack Query for server state.
- Use React Hook Form and schema validation for forms.
- Handle loading, empty, error and success states.
- Make financial figures clear and consistent.
- Do not fabricate backend data or claim demo data is real.
- Follow the product specification rather than inventing features.

## 9. Quality and Security
- Add tests for meaningful business logic.
- Validate untrusted input on the server.
- Never expose secrets, credentials or sensitive financial data in logs.
- Never weaken authentication or authorisation to make tests pass.
- Do not disable tests or TypeScript checks to hide errors.
- Run relevant tests and checks before declaring work complete.

## 10. Git and Collaboration
- Do not commit unless explicitly asked.
- Do not push, force-push, reset or delete branches without permission.
- Do not edit another agent's assigned files.
- Use separate branches/worktrees for independent concurrent tasks.
- Inspect diffs before merging.
- Never overwrite uncommitted user or agent changes.

## 11. Communication
At the end of each task, report:
1. What was implemented.
2. Files created or changed.
3. Dependencies added, if any.
4. Tests and checks performed, with actual results.
5. Known issues or outstanding decisions.

Do not claim tests passed unless they were actually run.
