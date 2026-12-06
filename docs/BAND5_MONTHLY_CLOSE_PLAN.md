# Band 5: Monthly Close & Practice Workflow

**Branch:** `beta-build`
**Status:** Plan recorded before implementation; local development only
**Scope:** Roadmap items #27–30
**Product goal:** Make Ujumu the daily operating workspace for an accounting practice's month-end process, connecting checklists, evidence, staff ownership and reviewer control.

## 1. Baseline and reuse decisions

The current tree already contains:
- A practice-wide month-end overview and readiness counts in Accountant Operations.
- `month_end_closes` with basic statuses and a readiness gate.
- Bank/eTIMS import and evidence review, exception counts, document requests, expenses and receivables.
- Workspace/business memberships and audit events.

Band 5 must extend these foundations, not create a second month-end dashboard or duplicate imports. The current `CLOSED` status is only a label; it does not yet enforce a write lock. That is a critical gap this band must close.

## 2. Delivery scope

### A. Reusable close templates (#30)
- Ship editable-in-meaning starter templates for VAT-registered SME, non-VAT SME and payroll-only clients. They are versioned built-in definitions, not tax advice.
- Allow a practice to create, list, rename, edit and archive its own templates and ordered task definitions.
- Task definitions include category, title, instructions, required/optional, priority and configurable due day within the selected calendar month.
- Generate a checklist for a selected client and YYYY-MM period. Store a snapshot of each task so later template edits cannot alter an already-generated close.
- Generation must be idempotent. A second request for the same template/period returns existing generated tasks without duplicates.
- Statutory work is represented as configurable review/reminder tasks. Do not hard-code filing due dates, applicability or promise filing.

### B. Period checklist and staff ownership (#27)
- Business- and period-scoped tasks with TODO, IN_PROGRESS, BLOCKED and COMPLETED states.
- Support owner/assignee, due date, priority, category, instructions and internal notes.
- Custom tasks can be added without a template. Reassignment and status changes are audited.
- Assignees must be active members of the same workspace or business; cross-workspace assignments are rejected.
- Required incomplete tasks block submission. Optional tasks remain visible but do not block.
- Existing imports, exceptions, evidence and expenses remain their own source workflows. The close checklist links work to them; it must not copy or silently modify source financial data.

### C. Practice workload matrix (#28)
- Extend the existing practice month-end overview with task totals (total, completed, overdue, blocked, unassigned), progress and nearest due date.
- Filter by period, client, assignee and task status; link each row/client to its task list.
- Aggregate server-side using the requesting member's authorised client set. Never aggregate all client data in the browser.
- Surface clients awaiting documents, blocked work and reviewer queues without inventing completion.

### D. Review, approval and period locking (#29)
- Explicit lifecycle: NOT_STARTED → IN_REVIEW → READY_FOR_FILING (preparer submission) → APPROVED (independent reviewer) → CLOSED (locked).
- Reviewer permission is separate from task-management permission. Reviewer controls are exposed only to workspace OWNER/ADMIN or business BUSINESS_ADMIN; lock/reopen controls only to workspace OWNER/ADMIN.
- Reviewer may return READY_FOR_FILING to CHANGES_REQUESTED with a required note; preparer returns it to IN_REVIEW and resolves the work.
- Approval must be by a different user from the submitter. Only an authorised reviewer can approve; only workspace OWNER/ADMIN can lock or reopen.
- Closing requires source readiness to pass and every required close task to be complete.
- Reopening a closed period requires a reason, elevated permission and an audit event. It removes the lock through an atomic state transition.
- A closed period must reject edits to dated financial source records, allocations and reversals, statement/eTIMS records, and status changes to linked exceptions. Enforcement must exist at the database boundary so a missed API route cannot bypass the lock.
- Records outside the closed period remain editable. Imported records whose period intersects a locked period must fail safely during confirmation.
- Read APIs and report exports remain available for closed periods.

## 3. Proposed data model and invariants

- `close_templates`: workspace-owned custom template metadata, active/archived lifecycle, creator/updater.
- `close_template_tasks`: ordered reusable task definitions belonging to one template.
- `close_period_tasks`: immutable task snapshot for a business and period, optional source template/task IDs, unique stable source key for idempotent generation, assignee, due date, status and audit timestamps.
- Extend `month_end_closes` with submitter/reviewer/lock metadata and workflow statuses while preserving existing rows.
- Composite foreign keys tie templates, template tasks, period tasks, assignees, businesses and workspaces to the same tenant.
- Use date-only values for due dates and YYYY-MM period validation. Calculate due dates in the business's calendar month, clamping configured day offsets to the month's last day.
- Lock checks use the business timezone for timestamped M-Pesa transactions and the source date for date-based invoices, expenses, bank entries and eTIMS records.
- Reopen and lock actions, task mutations and template mutations create audit events. Financial source data is never silently rewritten by checklist completion.

## 4. UI placement

Keep the existing Accountant Operations → Month-end close surface.
- Practice matrix: existing workspace overview, now with task progress/filters and drill-down.
- Client close detail: checklist, template application, add/edit task, assignee and due date.
- Review queue: submitted periods, blockers, submitter and reviewer actions.
- Template manager: starter templates plus custom practice templates, accessed from close workflow/settings rather than a new top-level navigation explosion.
- All screens must have loading, empty, error, permission and mobile states.

## 5. Execution sequence and checkpoints

1. **Record this plan first.** Preserve every existing uncommitted file and current dev service. No reset, stash, commit, push, merge, deployment or production DB action.
2. Inspect existing Accountant Operations routes, membership authorization, schema, audit conventions and all financial write paths.
3. Add schema + a new additive migration for templates, template tasks, close tasks, workflow metadata/statuses and database-enforced period guards.
4. Implement domain rules and repository operations: template CRUD, idempotent generation, task CRUD/assignment, server-side practice workload, submit/request-changes/approve/lock/reopen.
5. Add database and route integration tests for tenant isolation, membership assignments, idempotency, required-task blockers, transition rules, separation of duties, lock enforcement across source tables, and reopen behavior.
6. Build UI into the existing Month-end close area. Keep task state API-backed; no browser-only checklist state.
7. Verify migration generation/check, local migration application only after confirming the configured DB is the local development database, targeted DB tests, workspace tests, typecheck, build, browser smoke and `git diff --check`.
8. Inspect the final diff and update the feature architecture/Coming Soon status only for verified work. Report any unfinished lock coverage or production boundary plainly.

## 6. Explicit non-goals

- No automated tax filing, eTIMS transmission, KRA certification or hard-coded statutory due-date claims.
- No automated WhatsApp/email delivery as part of the close task engine.
- No new ledger, invoice, expense, bank or M-Pesa posting workflow.
- No arbitrary auto-completion based solely on the presence of an imported file.
- No background scheduler that depends on a browser timer.
- No production migration, real-client-data onboarding, commit, push or deployment.


## Implementation and verification record

**Status:** Implemented and verified in the local development tree on `beta-build`; not production-released.

### Delivered
- Three starter checklists (VAT-registered SME, non-VAT SME, payroll-only) and practice-owned custom template create/edit/archive/rename workflows.
- Idempotent template generation into period-specific task snapshots. Editing a saved template does not mutate tasks already generated for existing periods.
- Per-client close tasks with required/optional flags, category, priority, due date, assignee, notes, completion state, task audit and business/workspace membership validation.
- Practice workload matrix with server-side period, staff and status filters; per-business task totals, completed, overdue, blocked, unassigned and next due date. Per-client management/reviewer/lock permissions are evaluated independently.
- Workflow transitions: start, preparer submit, independent reviewer approval or reasoned return for changes, owner/admin lock, and owner/admin reasoned reopen.
- Financial readiness is recalculated inside the transition transaction. The checklist requires at least one required task and all required tasks complete before submission/approval/lock.
- The existing Accountant Operations month-end page was extended, not duplicated.
- Database guards protect dated financial records during READY_FOR_FILING, APPROVED and CLOSED. Guards cover transaction timestamps using the business timezone, invoices, expenses, bank and eTIMS rows, allocations, reversals, exceptions, close review/task rows, accountant imports and dependent evidence/budget/promise/receipt rows. The close transition uses a row lock that serializes with these guards.
- Reviewer return-for-changes unlocks the period for preparation; reopening a closed period requires workspace OWNER/ADMIN and a reason. Raw database invoice-write tests prove the guard cannot be bypassed by skipping the API.

### Migration record
- 0028–0031 are additive migrations. They were applied only to the verified local `pesarecon_dev` database.
- 0031 corrects timezone-normalised timestamp-to-date conversion in the period guard. Applied migrations were not edited after application.
- `pnpm db:check` passed after the final migration.

### Verification
- Full workspace tests: **463 passed** (reconciliation 41, shared 16, web 99, database 8, API 299).
- Band 5 targeted API/domain/PostgreSQL tests: **25 passed**.
- Database client integration after the timestamp guard correction: **3 passed**.
- Workspace typecheck: passed.
- Workspace production build: passed. Vite emitted two non-fatal annotation-position warnings from Zod dependency source; build completed successfully.
- Drizzle migration/schema check: passed.
- Browser smoke: **21 passed, 0 failed**, including the existing mobile and desktop acceptance checks.
- `git diff --check`: passed.

### Operational boundaries
- All results are local development evidence. No commit, push, merge, production migration or deployment was performed.
- Statutory tasks are configurable checklist reminders. Ujumu does not infer applicability or hard-code statutory filing dates, provide tax advice, submit returns or transmit eTIMS records.
- Overdue tasks and due dates are visible in the practice workload. This band does not add a separate scheduled statutory WhatsApp/email sender; actual messaging remains subject to the existing notification-provider configuration, approved templates and consent.
- Task completion is a human workflow record. It does not automatically reconcile M-Pesa, post accounting entries or mark source evidence as accepted.
- The period guard protects the covered dated financial tables in PostgreSQL. Production release still needs an independent security review, backup/restore rehearsal against the final release candidate, operational monitoring, deployment/rollback review and real-client pilot validation.
