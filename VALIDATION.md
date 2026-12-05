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
