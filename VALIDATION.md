# Validation and Better Interface review

## 1. Scope and assumptions

- Reviewed: the built export in `dist/` with the landing/composer, checkout, analysis progress (including the error state) and report dashboard views, plus the PDF download.
- Stack: Vite 8, React 18, TypeScript; hand-written CSS tokens in `src/styles.css`.
- Assumptions:
  - Payment needs an account only the operator has. It is an operator setting (`VITE_PAYMENT_LINK`) and is empty by default, so the site honestly runs free previews.
  - The price defaults to $4 (`VITE_REPORT_PRICE_USD`).
  - "AI agents" are implemented as on-device quantitative models, because a static export cannot hold model API keys. Each agent's details show its model name and "on-device".
  - Assets without a keyless feed use CSV import or clearly labelled simulated prices.

## 2. Coverage (six domains)

| Domain | Status | Evidence |
| --- | --- | --- |
| Accessibility | Checked | Native elements (form, fieldset/radios, details/summary, buttons). Labelled combobox with `aria-activedescendant`. Skip link. Visible 2px focus ring. `role="alert"` errors next to their fields. Polite live status during analysis. Progressbar values. Focus moves to each view's `h1`. Chart keyboard cursor. Stance never shown by color alone. Reduced-motion rule. Probe: targets passed, with 0 controls under 44px on the landing page. Not reviewed: screen-reader run with a real AT. |
| Layout | Checked | Playwright: no horizontal scroll on the report at 320 and 390. Probe: none at 320/390/1440 on the landing page, no overlaps, no clipped text. Screenshots: `390-first-screen.png`, `390-report.png`, `1440-landing.png`, `1440-report.png`, `320-forex-report.png` (scratch, not committed). |
| Writing | Checked | Verb-first buttons ("Continue to payment", "Run free preview", "Download PDF report"). Errors say how to fix ("Choose an asset from the list or type a ticker…", "Columns named Date and Close are required."). Every unavailable data type is named. Probe: no slogan stack, no glyphs, 28 prose words on the first 390 screen. |
| Typography | Checked | Six-token scale with 5 sizes per width in use (probe). 3 weights, 2 families, mono only for data. Inputs at 16px. Balance/pretty wrapping. Tabular numbers. |
| Colors | Checked | Semantic tokens over primitives. Probe contrast passed for all measured landing text. Status colors carry glyph + word. Not measured: contrast of report-view text, which the probe does not visit. Token math puts muted text `#8590a2` on `#171d28` above 4.5:1, but that is a calculation, not a rendered measurement. |
| UI | Checked | Transitions name their properties (150ms, `cubic-bezier(0.2,0,0,1)`). Press scale 0.96. Borders for structure and no border+shadow surface (probe chrome passed). The only shadow is on the floating listbox. |

## 3. Findings and fixes

| # | Severity | Location | Finding | Fix | Recheck |
| --- | --- | --- | --- | --- | --- |
| 1 | High | `src/components/Composer.tsx:71`, `:108` | The suggestion list opened on focus with an empty query and covered "Continue to payment", so the main action could not be clicked (Playwright click intercepted by the listbox). | Show suggestions only after typing (`showList`). | Playwright 23/23. The empty-search error appears inline. |
| 2 | Medium | `src/analysis/orchestrator.ts:88` | The base-case drift was too aggressive (live ETH, 2-month horizon: base path −24.5%), which overstated a "base case". | Capped drift at 5% of daily sigma per day and halved the consensus nudge. | Rebuilt. Unit tests still assert bull > base > bear. |
| 3 | Medium | `src/components/PriceChart.tsx:253` | Level labels in the right axis gutter would collide with the price tag and be clipped at the SVG edge. | Moved the labels inside the plot at the left edge, with a halo, and put the invalidation label below its line. Axis ticks near the price tag are hidden (`:113`). | 1440 screenshot: labels legible, no clipping. |
| 4 | Low | `index.html` | The share card was missing at the start. | Added title, description, favicon, og:title, og:image (`public/og-image.png`, 1200×630, rendered locally) and twitter tags. | Probe share passed. |
| 5 | Low | `src/App.tsx` hero | The first headline made a claim ("AI analysts") about how the work is done. | Changed it to a plain action-and-price headline, "A ten-agent market report for $4", with one plain explanatory line. | Probe slogans/copy-budget passed. |

## 4. Verification (final build, after the last source change)

- `npm run typecheck`: exit 0.
- `npm test` (vitest): 1 file, 9 tests passed.
- `npm run build`: built. `dist/index.html` uses `./assets/index-*.js`, `./assets/index-*.css` and `./favicon.svg`.
- Playwright (Chromium headless shell 159, system libraries extracted outside the repo), with `dist/` served under `/ipfs/site/`: **23/23 passed**. The run covered:
  - 390 first screen (button bottom 663px of 844)
  - empty-search error and combobox selection
  - checkout disabled state and the simulated AAPL report
  - agent row expansion
  - PDF download (`AAPL-long-assessment-2026-12-05.pdf`, 44,586 bytes, starts `%PDF-`)
  - live ETH report from Coinbase at 1440 (latest bar 2026-12-05)
  - chart hover into the scenario zone, overlay toggle, 1Y range and keyboard Home
  - live EUR/USD at 320 with volume marked unavailable
  - forced Coinbase 503 showing the error, retry and simulated fallback
  - CSV import (WTI) and "Analyze another asset"
  - no console errors and no horizontal scroll at 320/390
- Design probe `node .imd/reads/skills/design-critic/scripts/taste.mjs --out test/scratch/taste`: **16/16 checks passed**:
  - render, layout, targets, contrast, casing, tracking, eyebrows, type-sizes (5 per width), type-faces (2 families, 3 weights), glyphs, slogans, repetition
  - copy-budget (28 prose words at 390)
  - chrome, motion, share
- 390 first screen confirmed on the screenshot: header, headline, lead, asset search, horizon choice, price and "Continue to payment" are all visible.

## 5. Completion

Complete for the stated scope, with these limitations:
- WebKit/Safari was not run. Only Chromium was used.
- No assistive-technology session was run.
- The probe measures only the landing view, so report-view contrast is not measured.
- Payment enforcement and LLM-backed agents need a backend and are not part of this static build.
- Fundamentals, news, social, options and macro data are not connected and are reported as unavailable.


## Revision 2 (review findings)

### Commands and results
Run in a RAM-disk copy because the root filesystem had 0–30 MB free (see README):
- `tsc --noEmit`: passed, no errors.
- `vitest run`: 22 of 22 tests passed across 3 files.
- `vite build`: passed. `dist/index.html` references `./assets/index-pWnaQsb1.js` and `./assets/index-Dp49GJpv.css`.
- Design probe `taste.mjs`: **did not run.** Playwright installed, but Chromium headless shell could not start: `error while loading shared libraries: libatk-1.0.so.0`. I can't install system packages on this machine. No screenshots exist, and no rendered measurement (overflow, contrast, tap size, 320/390/1440 layout) is claimed for this revision.

### Interaction tests added (jsdom, `src/components/flow.test.tsx`)
- Free-preview copy: hero "Preview a market report", "Continue to free preview", "$0.00", checkout heading "Set up your free preview", "Total today $0.00", step "3. Preview setup", preview label visible.
- Verified checkout (env stubbed with test URLs and a mocked verify endpoint): clicking Pay shows "Waiting for payment confirmation", with no "I have paid" button. An unpaid check shows "Payment not confirmed." and does not start the analysis. "Start a new checkout" issues a new order. A confirmed matching order starts "Analyzing BTC".
- Simulated fallback with Coinbase at HTTP 503: the report is labelled simulated. After "New analysis", BTC still shows "Crypto · Live data", and checkout shows the Coinbase source.
- Keyboard search: after "S" and seven Arrow Down presses, `scrollIntoView({block:"nearest",inline:"nearest"})` was called on the active option, and focus stayed in the input.
- BTC/EUR, with the Coinbase product endpoint mocked: the "Bitcoin / Euro · Crypto · Live data" option appears, and checkout uses Coinbase.
- Report: ten rows say "rule-based quantitative model run in your browser". "Scheduled dates" lists Fed and BLS links, and "Events to watch" is present. A touch `pointerdown` followed by `pointerleave` changes the chart readout.

### Unit tests added (`src/analysis/revision.test.ts`)
- Long horizon with a 60-row close-only CSV (100 to 159): consensus, scenarios, path and agent scores are all finite. The summary has no NaN or "n/a". The unavailable list contains "120-session return unavailable: needs 121 daily closes".
- Flat close-only CSV: `rangeAvailable=false`. There is no doji, engulfing, hammer or shooting-star finding and no pressure finding. Order flow confidence is 0, and the unavailable list contains "Open, high and low were absent from the imported file".
- Calendar: events are sourced from federalreserve.gov and bls.gov, sorted by date and inside the window. EUR/GBP returns none.
- Inference adapter with a mocked endpoint: each agent uses its own model id, the orchestrator model writes the summary, a 503 falls back to the quantitative result with a note, and runs without inference are labelled quantitative.

### Better Interface review of the changed surfaces (static, no browser)
- Writing: next-step buttons now say what happens ("Continue to free preview", "Check payment", "Start a new checkout"). The error state names the problem ("Payment not confirmed.") and the next action. `src/components/Checkout.tsx`, `src/components/Composer.tsx`.
- Layout: the suggestion grid at ≤480px is `minmax(5rem, auto) minmax(0, 1fr)` with the tag on row 2 under the name (`src/styles.css`, `.combo-option` media block). The chart gutter is sized to the widest measured label plus 16px, with labels right-aligned 8px inside the edge (`src/components/PriceChart.tsx`, `labelWidth` and `gutter`).
- Accessibility: the active option is scrolled into view, focus stays in the combobox, a touch or pen tap selects a bar, mouse leave alone clears it, and Escape still clears. Payment status uses `role="status"` and `role="alert"`. The new `.link-button` has a focus-visible outline.
- Typography and colors: no new sizes (`--fs-caption`, `--fs-ui` reused) and no new colors (existing `badge-sim` and `--color-accent-text`).
- Limitations: none of the above was observed in a rendered browser on this machine (see probe result). The 320px suggestion layout and the chart gutter are verified by source reasoning only.

### Dated events
`src/data/events.ts` embeds the FOMC dates (Federal Reserve calendar) and the CPI and Employment Situation release dates (BLS schedules), retrieved 2026-12-05 and covering through 2027-09-15. The Fed lists its 2027 dates as tentative. Company earnings and token-unlock dates are listed as unavailable, because no attributable keyless calendar exists for a static site.


## Revision 3 (second review findings)

### Commands and results
Run in the repository after `npm ci` (disk space was normal this time):
- `npm run typecheck` (`tsc --noEmit`): passed, no errors.
- `npm test` (`vitest run`): **33 of 33 tests passed** across 4 files. The new file `src/components/findings.test.tsx` has one or more tests per finding.
- `npm run build`: passed. `dist/index.html` loads `./assets/…` with relative URLs.
- Design probe `node .imd/reads/skills/design-critic/scripts/taste.mjs --out test/scratch/taste`: **16/16 checks passed** at 320, 390 and 1440 wide (render, layout, targets, contrast, casing, tracking, eyebrows, type-sizes, type-faces, glyphs, slogans, repetition, copy-budget, chrome, motion, share). Playwright 1.x ran Chromium headless shell. The missing system libraries were extracted from Ubuntu packages into a temporary directory outside the repository. I looked at the 390 screenshot: the title, search field, horizon choice, price and "Continue to free preview" all fit on the first screen. The first screen is unchanged from the last revision.
- Rendered scratch script, Chromium at 390×844, with `dist/` served under `/ipfs/site/`: **7/7 passed**.
  - A 60-row flat CSV at 100 gives one chart label, "Resistance / support 100.00", plus "Invalidation 99.50". The label boxes overlap by 0 px².
  - The report has no horizontal overflow (scrollWidth 390) and there were no console errors.
  - The Market sentiment row reads "range across 60 imported closes" and "RSI at 50".
  - With BTC/EUR delayed 1.5 s, no "Other · CSV or demo" option appears. Enter and Continue keep the visitor on the composer. Once Coinbase answers, the option reads "Crypto · Live data".
  - A 59-row CSV shows "short.csv has 59 daily bars; at least 60 are needed…" and the run button is disabled.

### Findings and fixes
| Finding | Reproduced | Fix |
| --- | --- | --- |
| b3f84a16 paid order lost on Back | Yes, by source: `Checkout` owned the order in `useState`, so a remount made a new ID | `src/App.tsx` now holds the order and its confirmation (`order`, `paid`), keyed to the asset, feed and horizon. Checkout takes `order`/`paid`/`onPaid`/`onNewOrder`. If the order is paid, data setup shows "Payment confirmed" and a **Resume paid analysis** button in place of Pay. The composer shows a "Paid report waiting" notice with the same resume action. The entitlement is cleared only when the report is delivered, or when the visitor continues with a different asset or horizon. `Checkout.tsx` parses an imported CSV on selection and refuses fewer than `MIN_BARS` (60) bars, so Pay stays disabled. |
| 305174f0 progress rows mismatched | Yes: results went into an array in completion order and were read by roster index | `Progress.tsx` keys results by agent id. `analyse()` calls new `onAgentStart` hooks (all at once with inference, one at a time without), so each unfinished dispatched agent shows "Running". `onSynthesis` fires before the synthesis call, which sets "Cross-checking". The bar reaches 100% only in the new `ready` phase, after synthesis or its fallback returns. |
| 4606a464 BTC/EUR pending sent to CSV | Yes: `pending` lagged a render and the custom option was always appended | `resolveCoinbasePair` now returns `found`, `unavailable` or `error`. `Composer.tsx` works out the pending state synchronously from the query. While a lookup is pending it hides the custom option, and Enter or Continue only show "Checking Coinbase for this pair…". The custom option appears only after "unavailable". If the lookup fails, the visitor sees "Check Coinbase again" and "use your own CSV prices". |
| d01fa296 level labels overlap | Yes (same x and the same −5 offset) | `layoutLevelLabels()` in `PriceChart.tsx` merges levels that share a formatted price into one label ("Resistance / support 100.00", neutral text colour). It pushes distinct labels at least 15 px apart. Each line stays at its exact price. |
| 66eb1660 60 closes called a year | Yes | `yearWindow()` in `agents.ts` checks that the timestamps cover 365 days. The "52-week range" and "over the past year" labels are used only when they do. Otherwise the text names the count ("range across 60 imported closes", "across all 59 available daily returns (59 days)"), and both agents add "Full-year history unavailable…". Live Coinbase data now requests one optional older page, because the first page has only 300–350 days. I confirmed the request shape against the live API: 350 + 120 bars. |
| afbba08a synthesis labelled quantitative (advisory) | Yes | `Engine.mode` gains `synthesis`. The new `engineBadge()`/`engineSentence()` give "AI synthesis with rule-based specialist scores" and name the orchestrator model. Failed calls are described as fallbacks, for example "4 model calls were attempted and all failed". Agents now carry `fallbackFrom`. The dashboard shows the engine sentence under the timestamp line, and the PDF uses the same sentence. The truncated model disclaimer in the PDF is complete again. |

I found one more defect while checking the flat-series case. A flat series gave RSI 0, "59 consecutive up closes" and a 0% range position, so it read as bearish. `rsi()` now returns 50 when there are neither gains nor losses. Unchanged closes no longer extend a streak. A range with no width is treated as the midpoint.

### Better Interface review of the changed surfaces
- **Accessibility:** the pending-lookup and lookup-error hints use `role="status"`. Retry and CSV are real `<button>`s. Paid-state notices use `role="status"`. The resume action is a native button, disabled until a valid data source is set.
- **Writing:** each control says what it does: "Resume paid analysis", "Check Coinbase again", "use your own CSV prices". The CSV error gives the count, the minimum and the fix.
- **Layout:** the paid notice sits below the composer, so the first screen and its main action stay where they were. Chart labels never overlap (measured, see above).
- **Typography and colors:** no new sizes or colours. The merged level label uses the existing text colour `#e7eaf0`.
- **UI:** no new motion. The orchestrator dot moves from pulsing to done when the run is ready.
- **Not performed:** WebKit/Safari, assistive-technology sessions, and a rendered run of the paid flow against a real payment provider. The paid flow was exercised in jsdom with mocked endpoints.
