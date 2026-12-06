# Ujumu non-core UI redesign concept

**Status:** Design concept and implementation plan only. No application code, styles, components, routes, data, or behaviour are changed by this document.
**Reference environment:** Local development UI reviewed on 6 December 2026 at desktop width.

## 1. Scope

Redesign the secondary workspace surfaces so they feel like one deliberate product rather than a collection of generic forms and tables. Preserve all existing workflows, information, permissions, calculations, and route destinations.

### Explicitly frozen

- Dashboard
- Pricing
- Reconciliation
- Receivables: Invoices, Customers, and their existing receivables workflows

These pages are not redesigned. Shared-shell changes must not disturb their current composition.

### Redesign scope

- Client Businesses
- M-Pesa Transactions
- M-Pesa Statements / Imports
- Bank & eTIMS, including the existing month-end close tabs
- Exceptions Inbox
- Expenses, budgets, recurring expenses, and cash-flow views
- Client Documents and document-request views
- Financial Insights
- Reports, Report Studio, and accounting export profiles
- Practice HQ: overview, activity, and analytics
- Account & Practice Settings
- Supporting onboarding and client-portal surfaces receive visual consistency only unless separately approved

## 2. Design direction: calm financial confidence

Use the established Ujumu forest-green identity, but introduce a restrained supporting palette and more expressive card composition. The product should feel premium, warm, and composed, not playful or rainbow-coloured.

### Core palette

| Token | Colour | Use |
|---|---|---|
| Ink | #172820 | Main text and strong headings |
| Forest | #153329 | Existing navigation/sidebar identity |
| Emerald | #00A859 | Primary actions, active states, key highlights |
| Soft mint | #E8F5ED | Success surfaces, selected client accents |
| Sea glass | #EAF4F4 | Bank and evidence surfaces |
| Warm sand | #FFF4E2 | Due soon, review-needed, and attention states |
| Soft iris | #F1EEF8 | Integrations and secondary admin groupings |
| Rose | #FBEDEF | Blocked, failed, and destructive states |
| Porcelain | #F4F7F4 | Main light application canvas |
| White | #FFFFFF | Primary cards and reading surfaces |

Dark theme should use the existing deep charcoal/green base, with lighter tinted versions of the same semantic accents. Do not simply invert the light palette.

### Card and panel language

- Primary cards: white or dark-theme surface, 16–18px radius, quiet 1px border, soft low-elevation shadow.
- Feature cards: one gently tinted header or icon area, not a full saturated background.
- Metric cards: clear label, large tabular value, short context line, small icon tile. Use accent colour only for the icon tile or a slim edge.
- Nested panels: use a soft tinted surface or divider instead of placing a bordered card inside another bordered card.
- Large feature panels: allow one richer mint/teal wash per page, with a clear heading and one primary action.
- Reserve dashed borders for upload/drop zones. Do not use dashed containers for ordinary empty states.
- Avoid repeated green top borders on every card, excessive gradients, glow effects, and identical card grids on every page.

### Pills, chips, and status

- Success: soft mint background with deep green text.
- In progress / information: pale sea-glass blue.
- Needs review / due soon: warm sand with amber text.
- Blocked / failed: pale rose with restrained red text.
- Neutral / archived: cool grey.
- Selected filters and tabs: filled soft-mint pill with a thin emerald edge.
- Keep pills compact and readable. Do not turn every label into a badge.

### Typography and spacing

- Keep IBM Plex Sans and the existing financial monospace treatment for amounts and IDs.
- Page title: 28–30px, strong but not oversized. Subtitle: 13–14px, calm muted text.
- Section title: 16–18px. Body: 13–14px. Metadata: 11–12px, with sufficient contrast.
- Reduce overuse of tiny uppercase labels; reserve them for short section eyebrows and table headers.
- Use a consistent 8px spacing rhythm, 20–24px between modules, and 24px card padding on major panels.
- Use one strong primary action per page. Secondary actions are outlined; low-priority actions are text/ghost buttons.

### Tables and charts

- Tables should have readable row height, aligned numeric columns, non-wrapping critical values, clearer status pills, and calm hover states.
- Avoid dense metadata wrapping that turns one table row into a tall paragraph.
- On narrow screens, convert wide rows into compact record cards or expose details in a drawer rather than forcing horizontal scrolling.
- Charts share a consistent small palette: emerald for confirmed, amber for pending/unallocated, slate for neutral, rose for exceptions. Use blue/iris only where the information type calls for it.
- Charts should sit on quiet surfaces with clear units, useful legends, and compact contextual captions.

## 3. Page-by-page redesign concepts

### Client Businesses

Make this a polished client portfolio, not a wall of identical admin cards. Start with a wide portfolio introduction panel and a compact active-client count. Place search and any existing filters directly above the client collection. Use an elegant 2–3 column card grid with a list-view alternative only if the existing interaction model supports it. Each card gets a small identity tile, client name, existing registration/payment-account metadata, a restrained Active/Selected pill, and one clear Open action. Put Edit and Archive in a quiet overflow menu. Remove the nested scrolling card container; let the page scroll naturally.

### M-Pesa Transactions

Give the ledger a strong filter toolbar with search as the widest control and secondary filters grouped into a collapsible/expandable area. The table becomes the main visual anchor. Receipt and time remain the leading identity column; amount and unallocated amount are right-aligned and tabular; type and status use semantic pills. Keep rows compact and prevent payer/reference/source text from forcing awkward wrapping. Record details and less-used actions should use a side panel or row expansion, preserving the current actions.

### M-Pesa Statements / Imports

Retain the clear three-step process, but make it a refined progress ribbon with numbered stage pills and a short active-stage explanation. Use a two-column workbench: a prominent upload panel with a real drop area and source-account selector on the left; import history as clean, full-width list rows on the right. During preview, elevate the preview/review area and make rejected, duplicate, and accepted counts visually distinct. Keep the safety explanation as a small trust strip, not another large card.

### Bank & eTIMS

Treat this as a three-part evidence workspace. Give Bank, eTIMS Evidence, and Month-end Close a confident segmented navigation bar. Each section starts with a compact status strip, then a two-column work area: upload/import action on one side and review/settlement evidence on the other. Use sea-glass accents for bank data, a restrained blue for eTIMS source evidence, and emerald for completed review. Keep statutory caveats as concise inline helper copy. The close tab should feel like a focused checklist workspace with completion/progress, period identity, and task cards, not another long stack of unrelated panels.

### Exceptions Inbox

Replace the tall, cramped review rows with an actionable queue. At the top, show a small set of useful counts such as Open, High priority, Assigned to me, and Resolved recently only where supported by current data. Place status/type filters in a single compact filter bar. Each queue row should prioritise issue title/reference, amount or related record, one-line explanation, priority/status/assignee pills, and a clear Review action. Open the full evidence, note, and resolution controls in a side drawer. Keep multi-select actions in a sticky contextual bar that appears only when records are selected.

### Expenses

Give the four existing modes a proper pill-style tab bar: Register, Budgets, Recurring expenses, Cash-flow calendar. In Register, use a compact summary header and a clean filter row above the expense list. The empty state should be a small, attractive onboarding panel with an icon, one sentence, and Record Expense action, not a huge empty dashed rectangle. Budgets should use category cards with subtle progress tracks and readable variance. Recurring expenses should use compact schedule cards. Cash flow should get a calm calendar/list hybrid with amber for upcoming and rose only for overdue items.

### Client Documents

Make document collection feel like a client collaboration centre. The top panel should explain the upload-only, request-scoped security model in a small trust banner. Show requests as well-spaced rows or cards with title, period/client context, expiry date, upload count, and status pill. New document request is the primary action. The empty state should be visually warm and compact, with a single New request call to action. The external client upload portal should reuse the same visual language but remain clearly separate from the authenticated workspace.

### Financial Insights

Make Insights an editorial, chart-led page. Start with a compact row of four core measures, then use a dominant two-column composition: a large payment allocation visual and a receivables/collections panel. Follow with smaller evidence cards for reconciliation pipeline and exception composition. Give each chart a clear title, subtitle, legend, and interpretation line. Use consistent chart colours and avoid repeating the same generic white card styling for every visual. Do not add trend claims or metrics that the current API does not provide.

### Reports and Report Studio

Make Reports a report workspace rather than one long sequence of forms. Use three clear in-page sections or tabs: Reports, Report Studio, and Accounting Exports. Reports contains a compact summary strip, a report builder with report type/date range/preparer, and three distinct format pills/actions (PDF, XLSX, CSV). The report catalogue becomes a set of four clear report cards with icons and concise descriptions. Report Studio gets the most visual attention: left-side identity controls and colour selection, right-side live PDF preview in a framed document sheet. Accounting export profiles sit in their own focused panel/section.

**Duplicate editor decision:** the Report Studio / practice identity editor currently appears in both Reports and Settings because the same ReportBrandingPanel is mounted on both pages. Its single home should be Reports → Report Studio. Settings should no longer repeat the same editor. This is a navigation/ownership decision, not a change to branding behaviour or data.

### Practice HQ

Keep Overview, Activity, and Analytics as three clearly separated pill tabs beneath the page header. Move date controls into a compact filter toolbar that aligns cleanly with the tab bar. Overview leads with three summary cards and a well-spaced client portfolio table. Activity becomes a readable audit timeline/list with client, actor, action, and timestamp hierarchy; event detail opens in a side panel. Analytics becomes a dashboard-style page with portfolio totals, client comparison, and exception composition. Use one shared period control and avoid duplicating filter controls in multiple places.

### Account & Practice Settings

Turn the current long, stacked page into a Settings Centre. Use an internal left-hand section navigation with a right-hand content area. Sections: Profile, Practice, Team & Access, Notifications, Integrations, and API Access. Each section has one clear title, one-sentence description, and focused cards. Profile and Practice details should be compact and editable in place. Team & Access gets a member list with role pills and quiet row actions. Notifications and Integrations use provider/status cards, with unavailable or unconfigured services clearly labelled. API Access gets a separate security-focused panel. The Report Studio editor is removed from this page because Reports owns it.

## 4. Shared navigation and shell

Keep the current deep-forest sidebar identity and top workspace selector. The goal is refinement, not a new shell. Improve the sidebar's scanability by tightening labels and grouping the navigation more deliberately, while retaining every existing destination and keeping the frozen pages visually intact. The current scroll cue and persistent current-workspace panel can remain. Avoid adding decorative nav badges or extra status lights.

Suggested grouping:

- Workspace: Dashboard, Businesses, Practice HQ
- Receivables: Invoices, Customers (frozen page designs)
- Money records: M-Pesa Statements, Transactions, Expenses
- Review: Reconciliation (frozen), Bank & eTIMS, Exceptions
- Insights: Reports, Insights
- Administration: Documents, Settings, Pricing (Pricing page frozen)

The top header keeps workspace/business context, theme toggle, account menu, and beta label. Do not add another row of global chips.

## 5. Responsive and interaction principles

- Desktop: generous content width, intentional 2-column layouts, and no nested scroll regions unless a table truly requires one.
- Tablet: cards collapse to two columns; filters wrap in a controlled order; primary actions remain visible.
- Mobile: one-column panels, scrollable pill tabs when needed, compact filter drawers, and record cards in place of wide tables.
- Empty states are compact and action-oriented. Loading, error, unavailable, and success states use the same panel language.
- Focus rings, keyboard navigation, reduced-motion support, and adequate colour contrast remain mandatory.
- Do not change what an action does, what data is shown, who can access it, or how calculations work as part of a visual redesign.

## 6. Implementation plan (not executed)

1. **Foundation pass:** define shared surface, metric-card, status-pill, tab, filter-bar, empty-state, and settings-section patterns; verify light and dark themes.
2. **Portfolio and record pages:** Client Businesses, Transactions, Imports, Expenses, Documents.
3. **Review and practice pages:** Bank & eTIMS, Exceptions, Practice HQ.
4. **Reports and Settings:** make Report Studio the single home for PDF branding; reorganise Settings into sections.
5. **Visual acceptance:** compare before/after at 1440px, 1024px, 768px, and 390px; check dark mode; verify page scroll, no clipped controls, no horizontal overflow, readable tables, and consistent status semantics.
6. **Regression guard:** keep the four frozen surfaces visually unchanged and rerun the existing test suite. No backend, schema, workflow, route, or API changes are part of this design scope.

## 7. Acceptance criteria

- The secondary pages feel related through a consistent visual language but do not all look like copies of one card template.
- Cards have purposeful hierarchy, restrained tints, attractive spacing, and clear primary actions.
- Pills are semantic and sparse, not decoration.
- The PDF branding editor appears in one place only: Reports → Report Studio.
- Dense tables no longer create excessive wrapping or awkward nested scrolling.
- Empty states look intentional and provide a clear next action.
- Light and dark modes both feel designed rather than mechanically inverted.
- Dashboard, Pricing, Reconciliation, and Receivables remain as they are.
- This document is the only change required at the concept/plan stage; implementation begins only after explicit approval.