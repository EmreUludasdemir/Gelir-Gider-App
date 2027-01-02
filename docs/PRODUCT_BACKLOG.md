# Product Backlog

## How to Use This Backlog
This file is designed to translate product direction into executable work.

Each item includes:
- priority: `P0`, `P1`, `P2`, or `P3`
- impact: user and business value
- effort: estimated implementation difficulty
- dependencies: what should exist first
- acceptance criteria: what must be true before closing the item

## Priority Definitions
- `P0`: highest product value and immediate roadmap work
- `P1`: strong value, depends on P0 or ongoing stabilization
- `P2`: important platform and quality work
- `P3`: strategic or longer-horizon expansion

## Epic 1: Import Experience

### BG-001 - Multi-PDF Import Review Flow
- Priority: `P0`
- Impact: high
- Effort: medium
- Dependencies: upload preview and confirm APIs
- Goal: allow multiple bank statement PDFs to be uploaded, reviewed, and confirmed in a single workflow
- Acceptance criteria:
  - user can queue multiple PDFs in one action
  - each file shows parse status, duplicate state, and confidence signals
  - user can confirm all clean files in one action
  - duplicate files are clearly marked and do not create silent duplicate transactions
  - upload flow has passing web smoke coverage

- Verified in the web workbench: previously imported files and later copies of the same file in a batch are excluded from preview totals and save requests. The queue shows why each duplicate is skipped.
- Verified in the web workbench: a partial batch retains edits and retries only files rejected before writing. Files with an unverified save outcome remain available for review.
- Verified with PostgreSQL: valid statement rows and the file marker commit together. A failed write leaves both untouched, and concurrent confirmations of the same file produce just one import.
- Verified in the web workbench: unknown outcomes can be retried with the same edits on the atomic confirmation endpoint. Previews served by older APIs keep the existing review flow.
- Verified on PR #17: hosted CI/CD passed and all 29 Chromium scenarios passed after the workflow update. The browser suite uses mocked HTTP responses.

### BG-002 - Editable Import Preview
- Priority: `P0`
- Impact: high
- Effort: medium
- Dependencies: BG-001
- Goal: let the user correct parsed rows before saving
- Acceptance criteria:
  - description, date, amount, type, and category are editable before save
  - low-confidence rows are visibly highlighted
  - deleted rows are excluded from final save
  - final review summarizes saved rows and review-needed rows

- Verified in the web workbench: invalid or empty dates and category/type mismatches prevent submission. A type change keeps a category only if it is valid for the new type. Existing custom categories remain available until the row type changes.
- Verified in the web workbench: edited amounts support comma and point decimals, including fully specified Turkish and English grouping. Empty, ambiguous and out-of-precision edits require correction before submitting and are excluded from preview totals.
- Verified in the web workbench: the correction filter totals unresolved rows across files and opens the first affected file when confirmation is blocked. A corrected row stays visible until focus leaves it.
- The file queue shows live date, amount, and category counts. Each affected row counts once in the overall total, even when several fields need correction.
- A blocked confirmation focuses the first invalid field in the first affected file. The focused control exposes its field-specific error as an accessible description.
- The confirmation bar shows ready and blocked row counts together. Its primary action opens corrections while validation blocks the batch, then switches back to confirmation or retry.

### BG-003 - Parse Confidence and Review Signals
- Priority: `P0`
- Impact: high
- Effort: medium
- Dependencies: BG-002
- Goal: make the parser trustworthy by exposing where the system is uncertain
- Acceptance criteria:
  - each parsed row has a confidence signal
  - suspicious rows are labeled as `Guvenli`, `Incele`, or `Supheli`
  - aggregate quality score is shown at file and batch level
  - test cases cover low-confidence scenarios

- Batch review prioritizes rows flagged for review or suspicion, shows each source filename, and uses file-scoped insights for ranking and counts.
- Priority review items open the source file and move keyboard focus to the matching transaction in the editor.

### BG-004 - Import Preview Corrections Learning Loop
- Priority: `P1`
- Impact: medium-high
- Effort: high
- Dependencies: BG-002, BG-010
- Goal: use user corrections to improve future categorization
- Acceptance criteria:
  - user corrections are stored in a reusable rules model
  - repeated merchants benefit from learned suggestions
  - AI remains fallback, not the default path

## Epic 2: Dashboard and Analysis

### BG-005 - Dashboard 2.0 Summary Surface
- Priority: `P0`
- Impact: high
- Effort: medium
- Dependencies: existing dashboard summary endpoints
- Goal: make the dashboard the primary decision screen
- Acceptance criteria:
  - shows current month income, expense, and net balance
  - shows delta vs previous month
  - shows top spending categories
  - shows upcoming bills and budget pressure
  - layout works on desktop and mobile

- The desktop quick action, mobile shortcut, and empty-state card open the same manual transaction form directly.
- The monthly overview groups the signed net balance with income and spending. Five supporting indicators follow in a separate responsive section.
- Savings, budget usage, and recurring cost ratios explain unavailable inputs and retain valid zero percentages.
- Budget and subscription sections can load and recover independently while the cash-flow summary remains available. The dedicated Budgets page offers retry and identifies cached results after a failed refresh.
- The dashboard treats zero-limit budget categories with spending as over their limit and shows the monetary amount. The dedicated Budgets page applies the same rule to category cards, filters, and alerts.
- Budget status uses the configured calendar week, month, or year for each category. Budget totals use the matching period, and the dashboard usage indicator reflects monthly budgets. The analytics action feed uses the same period-specific spending for budget alerts. Smart notifications, push alerts, and their budget emails also use this calculation.
- Scheduled push and email budget alerts are deduplicated independently for each budget, period, and severity. A new period or escalation can trigger a new alert.
- Smart notification preferences persist per account. Scheduled jobs and manually triggered deliveries respect stored opt-outs. Web settings expose all five notification types with partial saves and retry feedback.
- The mobile header and desktop sidebar show current smart notifications on demand. The panel provides keyboard dismissal, retry, and links to available dashboard pages.
- The web Bills list offers payment status filters, pagination, and original-currency amounts. The list and reminders open the individual bill when its identifier is available.
- The bill payment status endpoint accepts retries without changing the recorded payment date or duplicating the next recurrence. The bill detail offers a confirmation, pending feedback and retry, and refreshes related views after success.
- Recurring bills keep their preferred day through shorter months and leap years. The preferred day resets when the schedule changes.
- Web users can create one-time or recurring bills from the Bills list. The form opens the new detail page on success.
- Bill creation accepts account-scoped idempotency keys. The web form reuses the same key when retrying identical inputs.
- Web users can edit a bill from its detail page. The shared form keeps failed edits and sends only changed fields.

### BG-006 - Financial Analysis Board
- Priority: `P0`
- Impact: high
- Effort: medium
- Dependencies: BG-005
- Goal: highlight patterns instead of only totals
- Acceptance criteria:
  - shows category pressure
  - shows recurring load
  - shows cash buffer or runway signal
  - shows where spending accelerated the most
  - shows at least one cutback recommendation

### BG-007 - Cash Flow Forecast
- Priority: `P1`
- Impact: medium-high
- Effort: medium
- Dependencies: bills, subscriptions, and transaction trends
- Goal: estimate likely end-of-month balance
- Acceptance criteria:
  - salary days and recurring charges influence the forecast
  - expected upcoming bills are included
  - forecast explains what inputs shaped the estimate

### BG-008 - Financial Health Score
- Priority: `P2`
- Impact: medium-high
- Effort: medium
- Dependencies: BG-005, BG-006, BG-007
- Goal: compress financial status into a single interpretable score
- Acceptance criteria:
  - score reflects savings rate, expense pressure, recurring load, and budget usage
  - score explanation is visible in UI
  - score never appears without explanation

## Epic 3: Subscription Intelligence

### BG-009 - Subscription Center
- Priority: `P0`
- Impact: high
- Effort: medium
- Dependencies: recurring payment detection
- Goal: separate subscriptions from generic transactions
- Acceptance criteria:
  - recurring merchants are grouped
  - monthly subscription total is visible
  - upcoming renewals are visible
  - user can confirm or dismiss a suggested subscription

### BG-010 - Recurring Payment Detection
- Priority: `P0`
- Impact: high
- Effort: medium-high
- Dependencies: clean transaction history
- Goal: detect repeating charges using amount, merchant, and cadence
- Acceptance criteria:
  - recurring candidates are generated automatically
  - detection tolerates small amount variation
  - false positives can be dismissed by the user
  - confirmed recurring merchants feed future suggestions

### BG-011 - Cancellation Candidate Suggestions
- Priority: `P1`
- Impact: medium
- Effort: low-medium
- Dependencies: BG-009, BG-010
- Goal: identify subscriptions worth reviewing
- Acceptance criteria:
  - suggestions are based on usage or overlap heuristics
  - suggestions are framed as review prompts, not hard claims

## Epic 4: Smart Transaction Management

- Transaction links support `type=income` and `type=expense`. The type selector and results follow the URL across reloads and browser history.
- Empty filtered results offer a clear action that restores the full list and returns focus to search. Empty history offers PDF upload.
- Failed transaction requests expose an inline retry and retain the current filters and search term.

### BG-012 - Bulk Transaction Editing
- Priority: `P0`
- Impact: high
- Effort: medium
- Dependencies: transaction list filters
- Goal: reduce manual cleanup time
- Acceptance criteria:
  - user can select multiple transactions
  - category, type, and tags can be updated in bulk
  - action is reflected immediately in UI and API responses

### BG-013 - Similar Transaction Categorization
- Priority: `P0`
- Impact: high
- Effort: medium
- Dependencies: BG-012, BG-014
- Goal: apply one correction to many similar rows
- Acceptance criteria:
  - similar merchant or description clusters are suggested
  - user can apply a category to a whole cluster
  - cluster logic is deterministic and testable

### BG-014 - Hybrid Category Engine
- Priority: `P1`
- Impact: high
- Effort: high
- Dependencies: merchant rules, user correction storage
- Goal: improve accuracy while controlling AI cost
- Acceptance criteria:
  - deterministic rule engine runs before AI
  - AI is only invoked when confidence is below threshold
  - categorization response includes reason metadata

## Epic 5: Explainable AI and Insights

### BG-015 - Explainable Category Decisions
- Priority: `P1`
- Impact: medium-high
- Effort: medium
- Dependencies: BG-014
- Goal: show why the system selected a category
- Acceptance criteria:
  - explanation references a rule, merchant match, or model rationale
  - explanation is visible where the categorization result is shown

### BG-016 - Anomaly Detection Expansion
- Priority: `P1`
- Impact: medium-high
- Effort: medium
- Dependencies: richer historical analysis
- Goal: catch meaningful outliers, not only raw spikes
- Acceptance criteria:
  - flags unusual amount changes
  - flags dense bursts of small purchases
  - flags forgotten subscriptions
  - each anomaly has a short explanation

### BG-017 - Monthly Finance Coach
- Priority: `P1`
- Impact: medium-high
- Effort: medium
- Dependencies: BG-006, BG-016
- Goal: provide a monthly summary with prioritized recommendations
- Acceptance criteria:
  - coach output includes summary, risks, and 3 recommendations
  - recommendations reference underlying transaction behavior
  - system degrades gracefully if AI is unavailable

## Epic 6: Production and Quality

### BG-018 - Parser PDF Corpus Tests
- Priority: `P2`
- Impact: high
- Effort: medium
- Dependencies: curated sample PDF set
- Goal: avoid regressions in bank statement parsing
- Acceptance criteria:
  - real sample PDFs exist for supported formats
  - parser tests verify normalized row output and confidence metadata

### BG-019 - AI Regression Test Suite
- Priority: `P2`
- Impact: medium-high
- Effort: medium
- Dependencies: stable AI prompts and fixtures
- Goal: keep AI-assisted outputs consistent enough for production
- Acceptance criteria:
  - fixtures exist for parse, insight, and anomaly prompts
  - tests catch prompt drift and contract breaks

### BG-020 - Audit Log and Security Visibility
- Priority: `P2`
- Impact: medium-high
- Effort: high
- Dependencies: user/session context in API
- Goal: improve operational trust and traceability
- Acceptance criteria:
  - critical actions are audit logged
  - failed login attempts are visible to operators
  - session management view exists for users or admins

### BG-021 - Monitoring and Recovery Playbook
- Priority: `P2`
- Impact: medium
- Effort: medium
- Dependencies: deployment pipeline maturity
- Goal: reduce operational surprises in production
- Acceptance criteria:
  - core health checks are documented
  - backup and restore steps are documented and tested
  - production config validation exists before deploy

## Epic 7: Longer-Horizon Product Expansion

### BG-022 - Shared Budget Mode
- Priority: `P3`
- Impact: medium
- Effort: high
- Dependencies: permission and data ownership model
- Goal: support couples or shared households
- Acceptance criteria:
  - multiple users can contribute to shared budgets
  - ownership boundaries remain clear

### BG-023 - Premium Packaging and Monetization
- Priority: `P3`
- Impact: strategic
- Effort: medium
- Dependencies: stronger product differentiation
- Goal: define what would belong in free vs premium tiers
- Acceptance criteria:
  - premium feature candidates are listed
  - AI usage limits and export/reporting limits are modeled

## Suggested GitHub Issue Format
Use titles like:
- `feat(import): add confidence-driven multi-pdf review flow`
- `feat(dashboard): add month-over-month spending analysis board`
- `feat(subscriptions): detect recurring merchants and renewal load`
- `feat(ai): explain category decisions with hybrid rule metadata`
- `chore(parser): add regression corpus for supported bank pdf formats`

## Recommended Immediate Sprint
1. BG-001 Multi-PDF Import Review Flow
2. BG-003 Parse Confidence and Review Signals
3. BG-005 Dashboard 2.0 Summary Surface
4. BG-009 Subscription Center
5. BG-012 Bulk Transaction Editing
