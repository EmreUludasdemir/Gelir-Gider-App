# Autonomous development progress

## 2026-11-24 — Duplicate PDF handling (BG-001)

- Baseline: default branch at `c29a20d` already included Dashboard 2.0 and a multi-PDF workbench. Open PR #10 covers dashboard performance. The default branch's CI/CD Pipeline passed and its E2E workflow failed.
- Decision: prioritize trust in statement imports. The workbench previously let users opt in to retrying files the API would reject and included those files in projected totals.
- Implemented: use the file hash returned by the existing preview API to identify additional copies in the same batch, including renamed copies. Both those copies and previously imported files remain visible with an explanation. They contribute no rows to the save request or preview totals. Confirmation is disabled when no eligible files remain.
- Research: [YNAB Spending Breakdown](https://support.ynab.com/en_us/spending-breakdown-H1H7YxmD0) and [Spending Trends](https://support.ynab.com/en_us/spending-trends-H1inlhzAc) expose which entries drive spending totals. The workbench applies that principle to the files and rows eligible to be saved.
- Verification: web lint, TypeScript, production build and Jest, including component regression tests for a mixed batch and a duplicate-only batch. Playwright could not start local Chromium because the environment denied socket creation. The browser smoke flow remains to be verified in CI.
- Next: keep edited rows for failed files after partial confirmation and retry only those files. Add coverage for a partial success followed by a successful retry.

## 2026-11-26 — Recoverable batch confirmation (BG-001)

- Baseline: draft PR #11 remains open. Its CI/CD pipeline passed and E2E failed, as it did on the default branch. This iteration builds on its duplicate filter.
- Decision: preserve corrections after a partial save. The API currently writes rows and the PDF marker separately, so an interrupted response may follow a write.
- Implemented: keep failed files and their edited rows in the workbench. Retry only confirmed pre-write rejections. Show an explicit status for unverified outcomes and retain a cumulative result by file hash. Pause edits while saving and require finishing or discarding the active review before starting a new upload.
- Research: [YNAB file-based import](https://support.ynab.com/en_us/file-based-import-a-guide-Bkj4Sszyo) describes skipping already imported entries. This flow likewise keeps saved files out of subsequent submissions.
- Verification: web lint, TypeScript, production build and 32 Jest tests passed. The workbench regression covers saved, retryable and unverified files in the same batch. Local Playwright could not launch Chromium.
- Next: make confirmation safe to retry after a connection loss by keeping saved rows and their file marker consistent. Preserve the existing per-row error reporting, and verify the browser smoke flow in CI.

## 2026-11-28 — Atomic PDF confirmation (BG-001)

- Baseline: default branch at `c29a20d`. Drafts #10, #11 and #12 remain open. The last applicable CI/CD run passed and the separate E2E run failed. This change builds on #12.
- Decision: use the existing per-user PDF hash constraint as the first write in the Prisma transaction. The PDF record and all validated rows commit or roll back together. [Prisma transaction documentation](https://www.prisma.io/docs/orm/fundamentals/transactions) and [Actual Budget import behavior](https://actualbudget.org/docs/api/reference/) informed the transaction and duplicate handling.
- Implemented: report invalid rows by position and submit valid rows together. An entirely invalid statement stays eligible for correction. A database write failure rolls back the whole confirmation, and the losing request in a concurrent confirmation receives the existing duplicate response. Post-commit cache and notification errors do not change the result of the import.
- Verification: API build and 514 Jest tests passed. API lint reported two existing warnings and no errors. A disposable PostgreSQL 16 integration check verified rollback of earlier writes, exactly one commit across concurrent retries, and independence between users. Browser E2E was outside the API verification.
- Next: let the workbench retry an unverified result after this server change is deployed. Keep the API and web changes compatible during rollout. Verify the browser smoke flow in CI.

## 2026-11-29 — Safe retry after an unverified save (BG-001)

- Baseline: default branch at `c29a20d`, drafts #10–#13 open. Last applicable CI/CD passed and the separate E2E workflow failed. This change builds on #13.
- Decision: preserve the file hash and exact edited rows when the client cannot verify a save. The API advertises an atomic confirmation route in its preview response. A mixed rollout may reject that route, but the web client keeps the retry on the atomic route. [Stripe's guidance on retrying an unverified request](https://docs.stripe.com/error-low-level#network-errors) informed the request replay behavior.
- Implemented: preserve the unresolved status across subsequent pre-write rejections and keep the original edits read-only until the API confirms a save or an existing import. The summary distinguishes an already recorded file from new rows. Older API responses retain the conservative retry behavior.
- Verification: API and web builds passed, web lint passed, and API lint had two existing warnings. All 517 API and 34 web Jest tests passed. Both PDF Playwright tests passed in Chromium with mocked API responses, including recovery when the first request already wrote the file. Coverage includes the HTTP route contract, mixed-version responses, and replay of identical edited rows.
- Next: get import browser coverage running on the integration target, then validate row-level corrections and date/type changes under BG-002.

## 2026-11-29 — PDF preview date and category validation (BG-002)

- Baseline: default branch at `c29a20d`, drafts #10–#14 open. The most recent eligible CI/CD passed and its separate E2E workflow failed. This change builds on #14.
- Decision: treat the statement date as a calendar day and require a compatible category before sending edited rows. [MDN date-input reference](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/input/date) documents the date-only value. [YNAB transaction review](https://support.ynab.com/en_us/getting-started-transactions-and-categories-SJejV3szx) informed explicit category review.
- Implemented: clearing an input date keeps the editor usable and identifies the required field. Dates display consistently across time zones. Changing transaction type clears incompatible categories. Suggestions, remembered categories, and bulk choices respect the selected transaction types. Existing custom categories remain visible until the user changes a row's type.
- Verification: web lint, TypeScript through production build, and all 38 Jest tests passed. Both Chromium PDF Playwright tests passed with mocked API responses and the America/Los_Angeles time zone.
- Next: validate edited amounts and improve the workflow for repairing unresolved rows. The stacked PRs still need integration coverage in GitHub Actions.

## 2026-11-30 — Localized PDF amount corrections (BG-002)

- Baseline: default branch at `c29a20d`, drafts #10–#15 open. Last eligible CI/CD passed and the separate E2E run failed. This change builds on #15.
- Decision: keep the amount as editable text until parsing succeeds. [MDN's decimal keyboard guidance](https://developer.mozilla.org/en-US/docs/Web/API/HTMLElement/inputMode) informed the control and [YNAB's number-format settings](https://support.ynab.com/en_us/how-to-adjust-your-plan-settings-SyFt35cAq) informed separate display and numeric payloads.
- Implemented: support `1234,56`, `1.234,56`, and `1,234.56`. A single separator followed by three digits is ambiguous and requires correction. Empty, malformed, negative and precision-losing edits are visible in the field and excluded from preview totals until corrected. Confirmation sends numeric amounts and preserves untouched statement values.
- Verification: web lint, TypeScript through production build, and all 43 Jest tests passed. Both Chromium PDF Playwright scenarios passed with mocked API responses. The retry scenario verified that a blank amount sends no request and that the corrected Turkish amount is sent as the same number on both attempts.
- Next: make the applicable GitHub Actions checks run for stacked import PRs, then add a review filter for unresolved rows across files.

## 2026-12-01 — CI coverage for stacked PDF changes

- Baseline: default branch at `c29a20d`. Drafts #10–#16 remain open. The 24 November [E2E job](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/45293953992) stopped during Chromium setup because the runner selected Ubuntu 26.04 and the repository pins Playwright 1.57.0. Its companion CI/CD run passed.
- Implemented: add `codex/**` to the target-branch filters for pull requests in CI and E2E. Pin E2E to Ubuntu 24.04, which has Chromium dependencies in the locked Playwright version. Existing push filters, job permissions and publish conditions are preserved.
- Research: [GitHub Actions workflow syntax](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax) explains how PR target filters work. [Playwright CI](https://playwright.dev/docs/ci) documents installing the browser and OS dependencies in the runner.
- Verification: actionlint passed. A local workflow check verified the branch filters, preserved push conditions and permissions, and Ubuntu 24.04 compatibility in the locked package. The full CI Playwright config passed all 29 Chromium scenarios locally with mocked API responses.
- Hosted validation: [CI/CD passed](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/46542026096) and the [E2E run](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/46542026194) installed Chromium on Ubuntu 24.04 and reached all 29 tests. Three sign-in, sign-out and registration tests failed because the browser saw the credentials CORS header twice. Removed the three explicit fixture headers that Playwright 1.57 already supplies to cross-origin mocked requests. All 29 tests then passed locally with a production web build, cross-origin HTTP fixtures and a temporary Socket.IO server.
- Next: verify the hosted CI run and then help users find unresolved rows across a multi-file import.

## 2026-12-02 — Filter required PDF corrections across files (BG-002)

- Baseline: default branch at `c29a20d` and drafts #10–#17 open. The latest [CI/CD](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/46543457435) and [E2E](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/46543457456) passed on #17.
- Decision: use a live per-file count and the existing editor to surface required date, amount and category corrections. [Copilot's To Review section](https://help.copilot.money/en/articles/11157550-quick-start-guide) informed the single review entry point.
- Implemented: the correction filter opens the first affected file and lists files with outstanding rows. Each file shows its count. A repaired row stays visible until focus leaves it. A blocked confirmation opens this view, and bulk actions apply only to visible selections in the active file.
- Verification: web lint, TypeScript in the production build, all 44 Jest tests, and both Chromium PDF scenarios passed locally. The browser tests use mocked HTTP responses.
- Next: report the exact fields that need correction in the file queue so users can prioritize recurring parser issues.

## 2026-12-03 — Show which fields need correction in each PDF (BG-002)

- Baseline: default branch at `c29a20d`, drafts #10–#18 open, and no open GitHub issues. Both [CI/CD](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/46776240651) and [E2E](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/46776240641) passed on #18, the base of this change.
- Decision: keep the existing correction filter and show the affected fields in each file’s queue entry. [W3C’s form error guidance](https://www.w3.org/WAI/tutorials/forms/notifications/) recommends identifying the relevant fields by name.
- Implemented: live date, amount, and category counts in Turkish and English. A row contributes once to the overall count, even when several fields need correction. The queue marks a file as requiring corrections even when parser confidence is high.
- Verification: web lint, the production build with TypeScript checks, all 44 Jest tests, and both targeted Chromium PDF scenarios passed. The browser tests use mocked HTTP responses and cover several errors on a single row and updates after repair.
- Next: move keyboard focus to the first invalid field when confirmation is blocked, and verify that the field’s error is announced.

## 2026-12-04 — Focus the first invalid PDF field on confirmation (BG-002)

- Baseline: default branch at `c29a20d`, PRs #10–#19 open, and no open issues. [CI/CD](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/46999548339) and [E2E](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/46999548344) passed on #19, the base for this iteration.
- Implemented: after a blocked confirmation, open the first affected PDF and move focus to its first invalid control once the editor renders. Center the control in the viewport above the sticky confirmation bar. Existing accessible descriptions expose field-specific error text. [W3C form guidance](https://www.w3.org/WAI/tutorials/forms/notifications/#after-submit) informed focus behavior.
- Verification: lint, production build with TypeScript checks, and 44 Jest tests passed. Both targeted Chromium PDF scenarios passed at desktop and 390 px viewport widths with mocked API responses. Tests verified Enter activation, date/amount/category focus and accessible descriptions, and file switching. Speech output was not manually tested.
- Next: make the confirmation bar distinguish rows ready to save from rows still blocked by validation so the advertised totals reflect what the user can submit.

## 2026-12-05 — Show PDF save readiness in the confirmation bar (BG-002)

- Baseline: default branch at `c29a20d`, PRs #10–#20 open, and no open issues. The preceding change passed [CI/CD](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/47233002055) and [E2E](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/47233002065).
- Implemented: show ready and correction-needed row counts together, with a batch status message and a primary action that opens the existing correction flow. Once the batch is valid, the action returns to confirmation or retry. Retry totals describe the payload to replay. [Copilot's review inbox](https://help.copilot.money/en/articles/8182433-copilot-intelligence-for-spending) informed the outstanding count and [W3C's status-message guidance](https://www.w3.org/WAI/WCAG21/Understanding/status-messages) informed the live summary.
- Verification: lint, production build with TypeScript checks, and 44 Jest tests passed. Both PDF Chromium scenarios passed at desktop and 390 px widths using mocked API responses. Tests covered mixed readiness, retry labeling, and the change from corrections to confirmation.
- Next: scope the batch confidence summary to both the file and row identity so repeated row IDs across statements cannot carry another file’s confidence label or inflate counts (BG-003).

## 2026-12-06 — Track PDF review signals by source file (BG-003)

- Baseline: default branch at `c29a20d`, PRs #10–#21 open, and no open issues. The preceding change passed [CI/CD](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/47451673547) and [E2E](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/47451673690).
- Implemented: carry the source file and its row insight through aggregation, ranking and rendering. The priority list shows up to four flagged transactions with their filenames. [Actual Budget’s import documentation](https://actualbudget.org/docs/transactions/importing/) provided context on bank-supplied IDs, and [React’s list guidance](https://react.dev/learn/rendering-lists) informed the composite render key.
- Verification: reproduced a count of three for one suspicious transaction with repeated IDs. The regression now reports one and confirms the ranked labels and filenames. Web lint, the production build with TypeScript checks, and all 45 Jest tests passed. Both PDF Chromium scenarios passed at desktop and 390 px widths with mocked HTTP responses.
- Next: let users open the source file and jump directly to a flagged transaction from the priority list.

## 2026-12-07 — Jump from priority review to a PDF transaction (BG-003)

- Baseline: default branch resolved to `claude/finance-tracker-app-01CwGjpwSVn1dh1sqZnkDXvU` at `c29a20d`. PRs #10–#22 are open and there are no open issues. PR #22 passed [CI/CD](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/47585688421) and [E2E](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/47585688436).
- Implemented: each priority item opens the source PDF in the editor and moves focus to the transaction heading. The full row view provides context for the selected transaction. [Copilot’s transaction review shortcut](https://help.copilot.money/en/articles/9834331-adding-widgets) and [W3C focus order guidance](https://www.w3.org/WAI/WCAG22/Understanding/focus-order.html) informed the direct action.
- Verification: web lint, TypeScript in the production build, and all 45 Jest tests passed. Both PDF scenarios passed at desktop and 390 px in Chromium with mocked API responses. Coverage includes file switches with shared row IDs, keyboard activation, focus, and visibility.
- Next: audit repeated dashboard quick actions and consolidate the highest-impact duplicated entry point across desktop and mobile.

## 2026-12-08 — Open the transaction form from dashboard shortcuts (BG-005)

- Baseline: default branch at `c29a20d`. PRs #10–#23 are open and there are no open issues. PR #23 passed [CI/CD](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/47719611803) and [E2E](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/47719611802).
- Implemented: replace the mobile button's unhandled event with the same direct form link used by desktop. The empty dashboard card uses the same URL. The Transactions page uses its own form toggle, focuses the form when opened, and returns focus to the toggle on close. [Monzo's home-screen action](https://monzo.com/help/payments-getting-started/web-low-balance) informed placement, and [Next.js 14's native history API guidance](https://nextjs.org/docs/14/app/building-your-application/routing/linking-and-navigating) informed query state.
- Verification: web lint, production build with TypeScript checks, 45 Jest tests, and all 10 dashboard Chromium scenarios passed. Mocked browser coverage verifies the link at 1280 px and 390 px, keyboard reopening, focus, browser Back, and manual submission.
- Next: make transaction list links with `type=income` or `type=expense` apply the matching filter and show it in the filter controls.

## 2026-12-09 — Open transaction links with the matching type filter

- Baseline: default branch at `c29a20d`. PRs #10–#24 are open and there are no open issues. PR #24 passed [CI/CD](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/47951125589) and [E2E](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/47951125551).
- Implemented: the URL supplies the income or expense filter for the first request and the selected control. The selector, expense presets, and reset update the type in browser history. Other query parameters remain available to the manual form, and filter controls stay mounted while results load. [Next.js 14's native History API](https://nextjs.org/docs/14/app/building-your-application/routing/linking-and-navigating) and [Copilot's transaction filters](https://help.copilot.money/en/articles/9554412-transactions-tab-overview) informed the implementation.
- Verification: 45 Jest tests and all 11 dashboard Chromium scenarios passed with mocked API responses. Coverage includes income and expense links, reload, reset, browser Back, unsupported types, and coexistence with the manual form.
- Next: distinguish an empty transaction history from a filter with no matches and offer a direct way to clear the active filters.

## 2026-12-10 — Give empty transaction results a recovery action

- Baseline: default branch at `c29a20d`, the recent draft stack remains open, and there are no open issues. PR #25 passed [CI/CD](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/48192369853) and [E2E](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/48192369649).
- Implemented: show a filter reset for zero matches and a PDF upload link for an empty history. Both reset entry points now use the same controlled filter state, clear the debounced search and URL type, and focus the search field. [Stack Overflow's empty-state pattern](https://stackoverflow.design/system/components/empty-states) and [Copilot's transaction filtering](https://help.copilot.money/en/articles/9554412-transactions-tab-overview) informed the distinction.
- Verification: web lint, production build with TypeScript, all 45 Jest tests, and all 13 mocked Chromium dashboard scenarios passed. The mobile reset scenario checks focus, the visible transaction, and the restored results count. The empty-history scenario checks the PDF upload link.
- Next: add retry for failed transaction requests and keep the active filters available while retrying.

## 2026-12-11 — Retry failed transaction requests in place

- Baseline: the detected default branch is at `c29a20d`, the recent draft stack remains open, and there are no open issues. PR #26 passed [CI/CD](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/48437141110) and [E2E](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/48437144130).
- Implemented: add a localized retry action to the results panel. The bound [SWR revalidation](https://swr.vercel.app/docs/mutation) reuses the current filtered request. The action remains in place and signals pending work as suggested by [Carbon's inline loading guidance](https://www.carbondesignsystem.com/building-blocks/core/components/inline-loading/guidelines).
- Verification: web lint, the production build with TypeScript, 45 Jest tests, and all 14 Chromium dashboard scenarios passed. The new browser scenario simulates HTTP 503, pauses the retry to verify pending state, and checks that expense and search filters survive recovery.
- Next: establish a clearer dashboard KPI hierarchy for balance, income, and spending on narrow screens.

## 2026-12-12 — Prioritize the monthly cash flow summary (BG-005)

- Baseline: default branch at `c29a20d`, recent stacked drafts open, and no open issues. PR #27 passed [CI/CD](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/48678614499) and [E2E](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/48678614492).
- Implemented: show net balance, income, and expenses together above the five supporting indicators. Preserve the sign of negative balances, use localized labels and number formats, and keep long amounts inside the narrow layout. The layout draws on [Copilot Money's cash flow grouping](https://help.copilot.money/en/articles/9682232-cash-flow-tab-overview) and [W3C's 320 CSS pixel reflow criterion](https://www.w3.org/WAI/WCAG22/Understanding/reflow).
- Verification: web lint, production build with TypeScript, 45 Jest tests, and all 15 mocked Chromium dashboard scenarios passed. The new scenario checks signed values, label order, and summary overflow at 320 px.
- Hosted follow-up: two auth smoke assertions expected the old English KPI label. They now verify the named monthly overview after login and registration. All 22 auth and dashboard scenarios passed locally.
- Next: show when a dashboard ratio is unavailable because its denominator is missing or zero, while preserving valid zero percentages.

## 2026-12-13 — Explain unavailable dashboard ratios (BG-005)

- Baseline on the detected default branch at `c29a20d` with no open issues and the recent draft stack open. PR #28 passed [CI/CD](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/48903554870) and [E2E](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/48903554471).
- Savings, budget usage, and recurring cost ratios now show a localized explanation when required data is unavailable. A ratio with valid inputs continues to show a percentage, including zero. This follows the distinction between configured budgets and recorded income in [Copilot Money](https://help.copilot.money/en/articles/5542019-income-vs-budget) and the distinction between missing and zero values in the [WHO data quality guidance](https://cdn.who.int/media/docs/default-source/data-quality-pages/2021_-dqa_module-2_desk-review-of-data-quality.pdf#page=34).
- Web lint, the production build with TypeScript checks, 45 Jest tests, and 25 mocked Chromium auth and dashboard scenarios passed. Scenarios cover calculable zero, missing denominators, independent HTTP 503 responses, and the 320 px layout.
- Next priority is to give dashboard budget and subscription sections their own recovery actions. A failed request can currently look like an empty budget section or hide the subscription section.

## 2026-12-14 — Recover budget and subscription sections independently (BG-005)

- Baseline: detected default branch at `c29a20d`, no open issues returned, and the latest drafts remain open. PR #29 passed [CI/CD](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/49044067417) and [E2E](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/49044067410).
- The dashboard shows monthly cash flow while budget and subscription requests load or fail. Each section has a localized status and retries its own request. A failed refresh labels cached figures as the last loaded data. Counts display a placeholder until their source is available.
- Research: reviewed [Copilot Money's data refresh controls](https://help.copilot.money/en/articles/9899887-improving-connections-performance), [Carbon's inline loading guidance](https://www.carbondesignsystem.com/building-blocks/core/components/inline-loading/guidelines), and [SWR error handling](https://swr.vercel.app/docs/error-handling).
- Verification: web lint, the production build with TypeScript, 45 Jest tests, and 25 mocked Chromium auth and dashboard scenarios passed. The recovery test delays one response, simulates two 503s, and checks keyboard retries without reloading the dashboard.
- Next: align budget pressure and warning indicators with the API's treatment of zero-limit categories so a category with a zero limit never displays an infinite usage percentage.

## 2026-12-15 — Treat zero-limit budget categories explicitly (BG-005)

- Baseline: the detected default branch points locally to `c29a20d`. No open issues were returned. PR #30 is an open draft and passed [CI/CD](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/49182975026) and [E2E](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/49182975010).
- The dashboard counts a zero-limit category as safe when spending is zero and as over the limit when spending is positive. Its risk row shows the recorded amount and a zero-limit warning. The KPI and budget pressure card use the same classification. Near-limit insights use percentages only where the limit is positive.
- Research: [Copilot Money's category FAQ](https://help.copilot.money/en/articles/10216528-categories-faq) describes hiding usage bars for zero budgets. The API's existing comparison of spending to the configured limit determines whether there is an overage.
- Verification: web lint, production build with TypeScript, 45 Jest tests, and 26 mocked Chromium auth and dashboard scenarios passed. The new scenario tests a mix of budgets at 320 px, including both zero-limit cases, alert counts, and a positive-limit percentage.
- Next: apply the same monetary explanation to zero-limit rows and alerts on the dedicated Budgets page, which still renders the API's capped percentage.

## 2026-12-16 — Explain zero limits on the Budgets page (BG-005)

- PR #31 remains an open draft and passed [CI/CD](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/49425357933) and [E2E](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/49425358025). The repository metadata confirms the default branch and the issue search returned no open issues.
- The Budgets page uses spending to classify zero-limit categories. It shows the overage in currency on the card and in the alert, classifies zero spending as safe, and explains why aggregate usage is unavailable when the total limit is zero. [Copilot Money's category FAQ](https://help.copilot.money/en/articles/10216528-categories-faq) describes omitting usage bars for zero limits.
- The API caps its usage percentage at 100. The page computes overage directly from spending and the limit because the API's remaining amount is floored at zero.
- Verification: web lint, production build with TypeScript, 45 Jest tests, and 28 Chromium scenarios passed. Two new scenarios cover zero-limit cards, status filters, currency alerts, and the aggregate when every limit is zero.
- The next priority is to give the Budgets page a recoverable error state. A failed budget request can currently look like an empty account.

## 2026-12-17 — Recover from budget request failures (BG-005)

- PR #32 remains open as a draft and passed [CI/CD](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/49679280948) and [E2E](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/49679281185). GitHub metadata confirms the default branch and the issue search returned no open issues.
- The Budgets page offers keyboard-accessible retry with pending feedback. An initial failure hides unverified totals, and an empty state requires a successful response. A failed refresh labels cached budget data and preserves the selected filter.
- [SWR's error handling guide](https://swr.vercel.app/docs/error-handling) describes rendering existing data alongside refresh errors. [Copilot Money](https://help.copilot.money/en/articles/9899887-improving-connections-performance) offers an in-app refresh action.
- Verification passed for web lint, production build with TypeScript, 45 Jest tests, and 30 Chromium scenarios. The new tests cover first-load HTTP 503 followed by an empty response, and failed refresh with cached and filtered results.
- Next priority is to check that weekly budget cards use weekly spending. The budget status endpoint currently queries one monthly date range for all budget periods.

## 2026-12-18 — Calculate spending within the budget period (BG-005)

- PR #33 remains an open draft and passed [CI/CD](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/49938067480) and [E2E](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/49938067535). GitHub metadata confirmed the default branch and the issue search returned no open issues.
- Budget status previously used a single monthly query across all periods. It now fetches expenses by calendar week, month, or year and uses an exclusive upper date bound to include the full last day. Weeks start on Monday in the existing server-local calendar. Cache keys change at week and month boundaries. The web card labels yearly budgets explicitly.
- [Revolut's analytics guide](https://help.revolut.com/help/accounts/budget-and-analytics/what-is-the-analytics-dashboard/) distinguishes weekly and monthly periods and documents their start controls. The budget API continues using the server calendar for this iteration.
- Verification passed for 518 API unit tests, four Chromium budget scenarios, and both TypeScript builds. API lint reported two existing warnings in the uploads module. The regression tests cover week and year rollover, the last day of each period, and cache rollover.
- The first hosted E2E run timed out in the previous budget refresh test. The test now triggers a reconnect revalidation explicitly. All four budget scenarios passed twice against the local production build.
- Next priority is to give the web budget summary separate totals for each period. Its aggregate currently adds weekly, monthly, and yearly figures together.

## 2026-12-19 — Show budget totals by period (BG-005)

- PR #34 is open and passed [CI/CD](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/50190685209) and [E2E](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/50190685360). GitHub metadata confirmed the default branch and the issue search returned no open issues.
- The Budgets page shows separate allocations, spending, remaining or overage amounts, and usage for each configured period. The dashboard's monthly usage and over-budget summary use monthly budgets. [Monzo's Trends guide](https://monzo.com/help/budgeting-overdrafts-savings/trends-months-years-web) describes separate monthly and yearly totals.
- Verification passed for web lint, the production build with TypeScript, 45 Jest tests, and 24 Chromium scenarios against the production build. The new test checks limits, spending, remaining amounts, and usage for three periods at 320 px, along with monthly-only usage on the dashboard.
- Next priority is to align budget messages in the analytics action feed with the configured calendar periods. The feed still compares all limits to monthly transactions.

## 2026-12-20 — Use budget periods in the analytics action feed (BG-005)

- PR #35 remains open and passed [CI/CD](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/50415442054) and [E2E](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/50415442057). GitHub metadata confirmed the default branch and the issue search returned no open issues.
- Budget actions now use the budget service's weekly, monthly, or yearly calculations. A rebuilt feed reads fresh spending after transaction mutations. Numeric usage appears for positive limits and an overage amount appears for zero limits. Cached feeds from the previous day are recalculated.
- [Revolut's spending analytics guide](https://help.revolut.com/en-US/help/accounts/budget-and-analytics/how-can-i-see-my-spending-and-income-analytics/) presents different timeframes for interpreting spending totals.
- Verification passed for 520 API unit tests and the API TypeScript build. API lint reported the two existing uploads warnings. Regression coverage includes an older cached feed, weekly and yearly actions, zero-limit wording, and bypassing stale spending.
- Next priority is to align smart budget notifications with budget periods. The notification service still queries monthly expenses independently.

## 2026-12-21 — Align smart budget notifications with budget periods (BG-005)

- PR #36 is open and passed [CI/CD](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/50557587107) and [E2E](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/50557587247). GitHub metadata confirmed the default branch and the issue search returned no open issues.
- Smart notifications now use fresh week, month, or year spending from the budget service. An exact limit is a warning. An overage displays its amount, including when the limit is zero. Push and scheduled email use the same message.
- [Monzo's budget target guide](https://monzo.com/blog/2017/03/31/budget-targets) documents an alert when spending exceeds the target. The two existing near-limit thresholds continue to apply.
- Verification passed for 523 API unit tests and the TypeScript build. API lint reported two existing uploads warnings. Tests cover each period, exact and zero limits, and the email payload with a mocked transport.
- Next priority is to prevent repeated scheduled alerts for the same budget period and severity. The scheduler currently sends every qualifying alert on each check.

## 2026-12-22 — Deduplicate scheduled budget alerts (BG-005)

- Continued from [draft PR #37](https://github.com/EmreUludasdemir/Gelir-Gider-App/pull/37), which passed [CI/CD](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/50697987082) and [E2E](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/50697987208). Reviewed the product documents and confirmed the default branch from GitHub metadata.
- Scheduled alerts reserve delivery separately for each budget, period, severity, and channel. The reservation expires at the same calendar boundary used to calculate spending. An explicit zero-delivery result releases only that channel for retry. [Monzo's budget target guide](https://monzo.com/blog/2017/03/31/budget-targets) informed the decision to keep limit breaches distinct from warnings. [Redis SET](https://redis.io/docs/latest/commands/set/) provides an atomic reservation with an absolute expiration.
- Verification passed for 528 API unit tests and the TypeScript build. API lint reported two existing uploads warnings. Five new scheduler tests cover overlapping checks, severity escalation, week rollover, independent channel retries, and Redis unavailability. Delivery providers and Redis were mocked in these tests.
- Scheduled delivery pauses when Redis cannot reserve the alert. Redis eviction or data loss can permit a repeat, and an interrupted delivery with an unknown outcome keeps its reservation until the period ends.
- Next priority is to persist notification preferences. They currently live in memory, so a restart or a second server instance can ignore a user's opt-out.

## 2026-12-23 — Persist smart notification preferences (BG-005)

- Continued from [draft PR #38](https://github.com/EmreUludasdemir/Gelir-Gider-App/pull/38) after its [CI/CD](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/50932237829) and [E2E](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/50932237679) runs passed. Reviewed the README, roadmap, backlog, and GitHub repository metadata.
- The notification preferences API now saves per-account settings in PostgreSQL. Partial updates preserve omitted settings. Budget alerts reuse the existing account flag. A single preference-filtered query selects users for each scheduled job, and manual delivery checks also respect stored opt-outs.
- [Monzo's notification settings guide](https://monzo.com/help/app-help/changing-notifications) demonstrates controls per notification type. This iteration provides durable backend settings for those controls. The migration keeps the existing smart defaults. Values held only in a prior server process's memory cannot be migrated.
- Local verification passed for 536 API unit tests, 18 API E2E tests with a mock database, the TypeScript build, and Prisma schema validation. API lint reported two existing uploads warnings.
- Next priority is exposing all five notification controls in web settings, with loading and save-error feedback.

## 2026-12-24 — Expose smart notification preferences in web settings (BG-005)

- Continued from [draft PR #39](https://github.com/EmreUludasdemir/Gelir-Gider-App/pull/39) after its [CI/CD](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/51204044310) and [E2E](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/51204044297) checks passed. Reviewed the README, roadmap, backlog, open pull requests, and default-branch metadata.
- Web settings now load and save five account notification preferences. A save sends only changed flags. Failed loads offer retry, failed saves keep edits, and the settings dialog supports keyboard navigation and small-screen scrolling.
- Reviewed [Monzo's notification settings](https://monzo.com/help/app-help/changing-notifications) for per-type controls and [W3C form feedback guidance](https://www.w3.org/WAI/tutorials/forms/notifications/) for status and error announcements.
- Local verification passed for 45 web unit tests, lint, and the production build with TypeScript. The new Playwright scenario covers 320 px, keyboard input, load and save retries, and saved values when reopening. The local Chromium launcher lacked its binary, so browser verification relies on the hosted workflow.
- Next priority is wiring the header bell to the smart notifications feed and replacing its static unread indicator with a data-backed state.

## 2026-12-25 — Connect the dashboard bell to smart notifications (BG-005)

- Continued from [draft PR #40](https://github.com/EmreUludasdemir/Gelir-Gider-App/pull/40) after its [CI/CD](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/51468745569) and [E2E](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/51468745555) checks passed. Reviewed the README, roadmap, backlog, and open PRs.
- The mobile header and desktop sidebar open the same notification panel. It fetches current entries from the authenticated API on demand and supports loading, empty, and retry states. Supported actions link to existing dashboard routes. The hard-coded unread indicator was removed because the API does not track read status.
- Reviewed [Monzo's notification categories](https://monzo.com/ie/help/using-monzo/help-notifications) and the [W3C modal dialog pattern](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/) for keyboard dismissal and focus restoration.
- Local verification passed for 45 web unit tests, lint, and the production build with TypeScript. Hosted Playwright covers mobile keyboard navigation and request recovery, plus desktop access and related-page navigation. The local Chromium launcher lacks its browser binary.
- Next priority is linking bill reminders to a working bill view. The API sends a bill destination that has no corresponding web page.

## 2026-12-26 — Add a web destination for bill reminders (BG-005)

- Continued from [draft PR #41](https://github.com/EmreUludasdemir/Gelir-Gider-App/pull/41) after [CI/CD](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/51691102493) and [E2E](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/51691102251) passed. Reviewed the README, roadmap, backlog, open PRs, and authenticated bills API.
- Added a read-only Bills page with due dates, original currencies, payment status filters, pagination, and load retry. The mobile header, desktop sidebar, and smart bill reminders link to it. Dates display in UTC to preserve the date of date-only values stored at UTC midnight.
- Reviewed [Copilot's dashboard guide](https://help.copilot.money/en/articles/6045480-dashboard-tab-overview) and [YNAB's scheduled transactions guide](https://support.ynab.com/scheduled-transactions-a-guide-BygrAIFA9?mobile-help=true) for visibility of upcoming payments and due dates.
- The production web build with TypeScript, lint, and 45 web unit tests passed locally. Browser scenarios cover reminder navigation, filters, pagination, and recovery from failed loads at 320 px. The local Chromium binary is unavailable, so these scenarios run in hosted Playwright.
- Next priority is opening the individual bill from its reminder. Current links open the list, and bill editing remains outside this iteration.

## 2026-12-27 — Open individual bills from reminders (BG-005)

- Continued from [draft PR #42](https://github.com/EmreUludasdemir/Gelir-Gider-App/pull/42) after its [CI/CD](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/51867948530) and [E2E](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/51867948556) checks passed. Reviewed the README, product documents, open PRs, and existing bill detail endpoint.
- Added a read-only bill detail route. The list and reminder panel link to it using the bill identifier. Reminders without a usable identifier keep their list link. The detail shows amount, due date, status, category and notes and handles missing records and retryable failures.
- Reviewed [Copilot's expected payment workflow](https://help.copilot.money/en/articles/3760068-creating-recurrings) and [Next.js 14 dynamic routes](https://nextjs.org/docs/14/app/building-your-application/routing/dynamic-routes).
- The web production build with TypeScript, lint, and 45 unit tests passed locally. Hosted Playwright covers reminder navigation, transient failure recovery, and a missing bill. The first run matched the shell route announcer as well as the bill message. The assertions now scope to the bill information region. The local Chromium binary is unavailable.
- Next priority is a safe mark-as-paid workflow. First verify that repeated requests cannot create duplicate recurring bills.

## 2026-12-28 — Make bill payment status updates safe to repeat (BG-005)

- Continued from [draft PR #43](https://github.com/EmreUludasdemir/Gelir-Gider-App/pull/43) after its [CI/CD](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/52029911897) and [E2E](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/52029911896) checks passed. Reviewed product documents, open PRs, and the existing bill status handler.
- The API changes an owned bill from unpaid to paid and inserts the next recurring bill within one PostgreSQL transaction. Only the request that changes the unpaid row inserts a successor. Retries return the recorded payment date. Analytics cache invalidation follows the commit.
- Reviewed [PostgreSQL's transaction isolation reference](https://www.postgresql.org/docs/current/transaction-iso.html) and [YNAB's recurring schedule workflow](https://support.ynab.com/scheduled-transactions-a-guide-BygrAIFA9?mobile-help=true).
- Local validation passed for 538 API unit tests, 18 API E2E tests with a mock database, and TypeScript build. Lint reported the existing two uploads warnings. The hosted workflow also runs a concurrent update test against its migrated PostgreSQL database.
- Next priority is adding the mark-as-paid control to the web bill detail and refreshing related views after confirmation. Historical duplicate bills are outside this iteration.

## 2026-12-29 — Record a completed payment from the web bill detail (BG-005)

- Continued from [draft PR #44](https://github.com/EmreUludasdemir/Gelir-Gider-App/pull/44) after [CI/CD](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/52192472411) and [E2E](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/52192472400) passed. Reviewed the README, roadmap, backlog, open PRs and existing bill API.
- Added an inline confirmation for recording a payment. The control handles cancellation, pending requests and retry, and only shows success after the API confirms the status. It refreshes bill list, upcoming bill, cash-flow and action feed caches after success. The action records existing payments without transferring funds.
- Reviewed [YNAB's scheduled transactions guide](https://support.ynab.com/scheduled-transactions-a-guide-BygrAIFA9?mobile-help=true) and [SWR's mutation and revalidation guide](https://swr.vercel.app/docs/mutation).
- Local validation passed for 45 web unit tests, lint and the production TypeScript build. The hosted browser scenario covers cancellation, failed write, pending state, retry and list refresh at 320 px. Local Chromium is unavailable.
- Next priority is making recurring due dates safe at month-end and leap-year boundaries.

## 2026-12-30 — Preserve recurring bill due days across short months (BG-005)

- Continued from [draft PR #45](https://github.com/EmreUludasdemir/Gelir-Gider-App/pull/45) after its [CI/CD](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/52414149161) and [E2E](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/52414149142) passed. Reviewed product documents, open PRs, and the bill recurrence code.
- Monthly and yearly bills stay in the target month and retain their preferred day for later periods. Weekly bills advance by seven UTC calendar days. An explicit due date or frequency change resets the stored day.
- The additive migration leaves existing dates intact. An existing bill without a stored day starts from its current due date. Any earlier drift cannot be inferred from existing rows.
- Reviewed [Stripe's billing cycle anchor example](https://docs.stripe.com/billing/subscriptions/billing-cycle) and [YNAB's scheduling guide](https://support.ynab.com/scheduled-transactions-a-guide-BygrAIFA9?mobile-help=true).
- Local validation passed for 547 API unit tests, 18 mocked API E2E tests, Prisma schema validation, and TypeScript build. The focused bill suite passed with a non-UTC server time zone. Lint reported two existing uploads warnings. Hosted PostgreSQL coverage checks January 31 to February 28 to March 31 with concurrent payment requests.
- Next priority is adding a web form for creating bills with due date and recurrence selection.

## 2026-12-31 — Add bill creation to the web (BG-005)

- Continued from [draft PR #46](https://github.com/EmreUludasdemir/Gelir-Gider-App/pull/46) after its [CI/CD](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/52642453156) and [E2E](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/52642453227) checks passed. Reviewed the README, roadmap, backlog, open PRs, and existing bill creation contract.
- Users can add a bill with a name, amount, currency, due date, category, and recurrence. The form accepts either decimal separator and preserves input after an error. Successful saves open the new detail page and invalidate related cached views.
- Reviewed [YNAB's scheduled transaction guide](https://support.ynab.com/scheduled-transactions-a-guide-BygrAIFA9?mobile-help=true) and [W3C's accessible form validation guidance](https://www.w3.org/WAI/tutorials/forms/validation/).
- Web lint, production TypeScript build, and 45 unit tests passed locally. Hosted Playwright covers invalid amounts, failed save, retry, and navigation at 320 px.
- Next priority is adding idempotency to bill creation so a retry after a lost response cannot create a duplicate. The existing create API has no such protection.

## 2027-01-01 — Prevent duplicate bills on create retry (BG-005)

- Continued from [draft PR #47](https://github.com/EmreUludasdemir/Gelir-Gider-App/pull/47) after its [CI/CD](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/52867775341) and [E2E](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/52867775329) checks passed. Reviewed the README, roadmap, backlog, open PRs, and bill creation flow.
- Added an optional account-scoped Idempotency-Key to bill creation. A PostgreSQL unique constraint and Prisma nested write prevent concurrent retries from creating a second bill. Reusing a key with changed data or after deletion returns a conflict. Existing clients may still omit the header.
- The web form reuses its key for the same normalized inputs while the form remains open. Reloading or leaving the form starts a new request identity.
- Reviewed [Stripe's idempotent request guide](https://docs.stripe.com/api/idempotent_requests) and [Prisma's unique-constraint handling](https://www.prisma.io/docs/orm/v6/prisma-client/debugging-and-troubleshooting/handling-exceptions-and-errors).
- Validation covers legacy requests, concurrent PostgreSQL writes, payload conflicts, retry after deletion, and key reuse in the web flow. Next priority is editing existing bills from the web detail view.

## 2027-01-02 — Edit bills from the web detail page (BG-005)

- Continued from [draft PR #48](https://github.com/EmreUludasdemir/Gelir-Gider-App/pull/48) after its [CI/CD](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/53059808735) and [E2E](https://github.com/EmreUludasdemir/Gelir-Gider-App/actions/runs/53059808814) checks passed. Reviewed the README, roadmap, backlog and bill update contract.
- The web detail page links to a prefilled form for name, amount, due date, recurrence and category. Bill creation shares the same form. The edit submits only changed fields, preserving existing recurrence dates and custom categories on unrelated changes. Currency is read-only because the update endpoint does not accept it.
- Failed saves retain the draft. Successful saves refresh the bill detail and related views. Submitting an unchanged form returns to the detail without a write.
- Reviewed [YNAB's scheduled transaction editing guidance](https://support.ynab.com/en_us/editing-and-deleting-scheduled-transactions-a-guide-Skru9yNJo?mobile-help=true).
- Web lint, the production TypeScript build and 45 unit tests passed. The focused Playwright suite includes a 320 px edit scenario covering existing values, unchanged submissions, a failed save and retry. The browser suite runs on GitHub Actions.
- Next priority is support for reviewing and correcting bill reminders and notes from the web form.
