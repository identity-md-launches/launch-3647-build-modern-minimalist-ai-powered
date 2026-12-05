# Quorum design system

Extracted from the final source (`src/styles.css`, `src/components/*`). Use it to add a page that belongs to the same product.

## Overview

Quorum is a single-page market-research tool for retail and semi-professional traders. The look is a dark terminal, closer to TradingView and Bloomberg than to a marketing site. It is dense but calm: flat surfaces separated by 1px borders, one blue action per view, and green/red/amber used only for market direction. Numbers use monospace with tabular figures. Prose uses the system sans. The journey is linear (Search → Horizon → Pay → Analyze → Report) and each step is its own view inside `src/App.tsx` (state `stage`, no router). On each step change, focus moves to the view's `h1` (`#flow-title` / `#hero-title`).

## Colors

Defined in `src/styles.css` `:root`, hex notation. Primitives (`--gray-*`, `--blue-*`, `--green-400`, `--red-400`, `--amber-400`) are never used in components. Components use the semantic roles:

| Token | Value | Use |
| --- | --- | --- |
| `--color-bg` | `#0b0e14` | Page background, input fields |
| `--color-surface` | `#11161f` | Panels (`.panel`) |
| `--color-surface-raised` | `#171d28` | Buttons, notices, dropdown, badges |
| `--color-border` | `#232b38` | Panel borders, row dividers, selected option |
| `--color-border-strong` | `#343e4f` | Control borders (inputs, chips, horizon cards) |
| `--color-text` | `#e7eaf0` | Headings and primary text |
| `--color-text-secondary` | `#a3acbb` | Body copy inside panels |
| `--color-text-muted` | `#8590a2` | Captions, labels, table headers |
| `--color-accent-solid` / `-hover` | `#2563eb` / `#3d7bfd` | The one filled primary button per view, current-price tag |
| `--color-accent-text` | `#8fb4ff` | Links, selected horizon border, step numbers |
| `--color-on-accent` | `#ffffff` | Text on the accent fill |
| `--color-focus` | `#8fb4ff` | 2px focus outline |
| `--color-bull` / `--color-bear` / `--color-neutral` | `#26c281` / `#f2545b` / `#e3b341` | Bullish, bearish and neutral stance only, always paired with a word and a ▲ ▼ ◆ glyph |

Chart series colors are local constants in `src/components/PriceChart.tsx` (`COLORS`): SMA 20 amber, SMA 50 blue, SMA 200 violet, Bollinger slate, VWAP cyan. Contrast was measured by the taste probe on the landing page only (all text at or above 4.5:1); see VALIDATION.md.

## Typography

- Families: `--font-sans` (system UI stack) for all text; `--font-mono` (`ui-monospace` stack) only via `.num` for prices, scores, tickers and dates in data. No web fonts are loaded.
- Weights: 400 body, 500 labels and row names, 600 headings and key figures.
- Scale (six sizes): `--fs-caption` 12px, `--fs-ui` 14px, `--fs-body` 16px, `--fs-title` 20px (panel `h2`), `--fs-display` 28px (view `h1`, price, verdict), `--fs-hero` 40px (landing `h1` from 960px only). The probe counted 5 sizes per width.
- Headings: line-height 1.15, `text-wrap: balance`, tracking −0.02em at 28px and −0.03em at 40px. Paragraphs use `text-wrap: pretty`; long copy is capped at 56–75ch.
- Inputs are 16px so iOS does not zoom. Sentence case everywhere; no uppercase labels.

## Layout

- Spacing tokens `--space-1`…`--space-7`: 4, 8, 12, 16, 24, 32, 48px.
- `.shell`: max-width 1240px, 16px side padding, 24px from 720px.
- Landing `.hero`: one column; from 960px two columns (7fr composer, 5fr agent roster).
- Flow pages (`.flow`): one column, max 720px.
- Report `.grid`: one column below 1024px; 12 columns above, with `.span-4/5/6/7/8/12` helpers. Order: verdict + summary, chart, agent table, consensus + scenarios, setups + catalysts, unavailable information.
- Agent rows (`.agent-row summary`): two-line grid below 720px (name/stance/score, then bar/confidence); a single five-column row above.
- Tables sit in `.table-wrap` (`overflow-x: auto`) so the page never scrolls sideways. Verified at 320, 390 and 1440px.

## Elevation and depth

The surface system is flat. Panels use a border and no shadow. The only shadow is on the open suggestion list (`.combo-list`), which floats over content: a 1px ring plus a 16px/40px drop shadow. There are no cards inside cards: within a panel, items are separated by 1px top borders (`.setup`, `.catalyst`, `.roster li`, `.run-list li`).

## Shapes

`--radius-sm` 6px (options, file button), `--radius-md` 10px (buttons, inputs, horizon cards, notices), `--radius-lg` 14px (panels). Chips, badges, meters and progress bars are fully rounded (999px). Notices carry a 3px left rule in the status color.

## Components

| Component | Source | Notes |
| --- | --- | --- |
| Button `.btn`, `.btn-primary`, `.btn-ghost`, `.btn-block` | `src/styles.css` | 44px minimum height, `scale: 0.96` on press, transitions name their properties (150ms, `--ease-out`). One `.btn-primary` per view. |
| Asset combobox | `src/components/Composer.tsx` | ARIA combobox + listbox, arrow keys/Enter/Escape. Suggestions appear only after typing (`showList`), so the list never covers the main button. Inline error with `role="alert"`. |
| Horizon selector | `Composer.tsx`, `.horizon-option` | Native radios inside a fieldset, styled as three cards. |
| Stepper | `src/components/Stepper.tsx` | Ordered list, `aria-current="step"`. |
| Checkout summary | `src/components/Checkout.tsx` | `dl.summary-list`, `.total`, notice explaining preview mode, CSV file input or simulated choice for assets with no feed. |
| Run list | `src/components/Progress.tsx` | Per-agent status dots (pulse animation stops under reduced motion), `role="progressbar"`, polite live status, error notice with retry, simulated fallback and back. |
| Panel `.panel` + `.panel-head` | `styles.css` | Title `h2` left, muted hint right. |
| Verdict meter | `src/components/Report.tsx` | Diverging gradient (`in oklab`) with a marker, `role="img"` label. |
| Price chart | `src/components/PriceChart.tsx` | SVG candles or line, volume pane, toggles (`.chip[aria-pressed]`) for SMA 20/50/200, Bollinger, VWAP (disabled without volume), key levels and scenarios, 3M/6M/1Y range, a pointer and keyboard (←/→/Home/End/Esc) cursor that drives a readout above the chart. |
| Agent row | `Report.tsx`, `.agent-row` | Native `details/summary`; the diverging score bar is backed by the text score and stance. |
| Badge `.badge`, `.badge-live`, `.badge-sim` | `styles.css` | Data mode and setup direction. |
| PDF report | `src/pdf.ts` | jsPDF, loaded on demand when the user clicks download. |

## Do's and don'ts

- Do start a new view with `<section className="flow">`, a `Stepper` if it is part of the journey, and an `h1 id="flow-title" tabIndex={-1}`.
- Do group content in `.panel` and separate rows with borders, not nested panels.
- Do pair green/red/amber with a word and a glyph; never use them for anything except market direction.
- Do give any number that changes `.num`.
- Don't add a second filled button to a view; secondary actions use `.btn` or `.btn-ghost`.
- Don't add font sizes outside the six tokens, uppercase labels, or `transition: all`.
- Don't present simulated or imported data without its badge and source line.

Recipe for one more page: add a `stage` value in `src/App.tsx`, render `<section className="flow">` with a `Stepper` and `h1`, put content in one `.panel` with `.summary-list` or `.list`, and end with an `.actions` row holding one `.btn-primary` and one `.btn-ghost`.


## Revision 2 additions (from the current source)

- **Engine label.** `PREVIEW_LABEL = "Quantitative research preview"` (`src/config.ts`). It is shown as a `.badge.badge-sim` in the hero `.mode-note` (flex, wraps, `--fs-caption`, muted text), in the roster header, the checkout "Agents" row, the progress panel heading, the report header badge (next to the data badge) and the PDF. The per-agent row shows a `.a-model` line under the agent name (caption size, muted) with the model id or "method · rule-based". The progress list and the roster use `.run-model` and `.roster-model` with the same style. The HTML title, description and og:title come from a Vite `transformIndexHtml` plugin and switch when `VITE_AGENT_INFERENCE_URL` is set.
- **Suggestions ≤480px.** `.combo-option` uses `grid-template-columns: minmax(5rem, auto) minmax(0, 1fr)`, `row-gap: 2px`. The ticker wraps anywhere, and `.tag` moves to column 2 on its own row, wrapping normally. Above 480px the three-column row (`5.5rem | 1fr | auto`) is unchanged.
- **Chart axis.** The right gutter is the widest formatted tick or last-price label (canvas `measureText` at 12px in the body font, or 7.4px per character without canvas) plus 16px, capped at 40% of the chart width. Labels are `text-anchor: end` at `width − 8`. The last-price marker fills the gutter. Close-only imports draw a single `#8fb4ff` closing-price line with a C-only readout, and the note "Open, high and low were absent from the imported file".
- **Chart input.** Mouse hover moves the cursor, and pointer leave clears it for mouse only. A touch or pen pointer down selects the nearest bar or scenario point, and the selection holds until the next tap, an arrow key or Escape.
- **Checkout states.** Idle shows a primary "Pay $X" link. Pending shows a neutral `.notice` with `role="status"` and a primary "Check payment" button. Unconfirmed or error shows `.notice-error` with `role="alert"` and the bold lead "Payment not confirmed.", plus "Check payment" and a secondary "Start a new checkout". The free preview is a `.link-button` (accent text, underlined, 2px focus outline) under the actions. When checkout is disconnected, the copy is "Set up your free preview" and "Total today $0.00".
- **Catalysts panel.** It has three `.block` groups. "Scheduled dates" lists a `<time>` stamp in UTC, the title, a detail line and a source link per event, or "Upcoming event dates unavailable for SYMBOL in this horizon." "Price and indicator triggers" keeps the existing `.catalyst` rows. "Events to watch" is a `.list` of undated themes.


## Revision 3 additions (from the current source)

- **Paid order states** (`src/App.tsx`, `src/components/Checkout.tsx`):
  - After the provider confirms an order, checkout shows a neutral `.notice` with `role="status"`: "Payment confirmed for order XXXXXXXX…". A primary **Resume paid analysis** button replaces Pay. The button is disabled until a valid data source is chosen, and the "free preview" link is hidden.
  - The composer shows a `.notice` under the form, spaced `--space-3`, with "Paid report waiting" and a `.link-button` labelled "Resume paid analysis".
  - The CSV input shows `.field-error` with `role="alert"` when a file has fewer than 60 bars.
- **Pair lookup hint** (`src/components/Composer.tsx`):
  - While Coinbase is checking a pair, `.field-hint` with `role="status"` reads "Checking Coinbase for this pair…".
  - If the check fails, the hint names the error and offers two `.link-button`s: "Check Coinbase again" and "use your own CSV prices".
- **Run list states** (`src/components/Progress.tsx`):
  - Each specialist row reads Queued, then Running (`.dot.running`), then its stance and score. Rows are keyed by agent id.
  - The orchestrator row reads "Waits for all agents", then Cross-checking (`.dot.running`), then Done (`.dot.done`).
  - `aria-busy` turns off once the run is ready.
- **Key-level labels** (`src/components/PriceChart.tsx`, `layoutLevelLabels`):
  - Labels are 12px, left-aligned at `pad.l + 6`, with a 3px `#11161f` halo.
  - Levels with the same formatted price share one label in `#e7eaf0`, for example "Resistance / support 100.00".
  - Distinct labels sit at least 15px apart, and each dashed line stays at its exact price.
- **Engine provenance** (`src/components/Report.tsx`):
  - The badge reads "AI model review", "AI synthesis with rule-based specialist scores", "Rule-based fallback" or "Quantitative research preview".
  - A `.stamp` line under the data timestamp gives the full engine sentence, including model names and fallback counts.
