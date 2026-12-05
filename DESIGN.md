# Quorum design system

Source of truth: `src/styles.css` (tokens in `:root`, then components), the React components in `src/components/`, and the chart colours in `src/components/PriceChart.tsx`. This document describes the light financial theme introduced in revision 4. It replaces the earlier dark theme.

## Overview

Quorum is a research desk for retail and professional investors. They search an instrument, choose a horizon and read a dense, institutional-style report. The interface reads like a modern brokerage terminal in light mode. A pale cool-grey page holds white surfaces lifted by soft shadows. Text is near-navy. One blue marks everything interactive. Colour otherwise carries meaning only:

- **Direction:** green is up or bullish, red is down or bearish, amber is neutral or caution. Every coloured value also has a sign, a word or a label, so colour is never the only cue.
- **Asset class:** each class has its own tinted chip (crypto violet, stock teal, ETF indigo, forex fuchsia, commodity olive, index and other slate). The same chip appears in the watchlist, the search results and the selected-asset line.

Density is medium-high: 14px UI text, 44px rows, tabular numerals for every figure. The landing page puts the search form first, with the Markets watchlist and agent roster beside it on desktop and below it on phones.

## Colors

Notation: hex, primitives named by hue, semantic tokens by role. Components use only `--color-*` tokens.

| Role token | Primitive | Value | Use |
| --- | --- | --- | --- |
| `--color-bg` | `--gray-25` | `#f6f8fb` | Page background |
| `--color-surface` | `--gray-0` | `#ffffff` | Panels, header, inputs, buttons |
| `--color-surface-raised` / `--color-surface-hover` | `--gray-50` | `#eef2f7` | Badges, notices, row and button hover |
| `--color-border` | `--gray-100` | `#e2e8f0` | Dividers, header rule, table rules |
| `--color-border-strong` | `--gray-200` | `#cbd5e1` | Input and button outlines, horizon cards |
| `--color-text` | `--gray-900` | `#0f1b2d` | Headings, values |
| `--color-text-secondary` | `--gray-600` | `#3f4b5c` | Body copy, notices |
| `--color-text-muted` | `--gray-500` | `#556275` | Hints, captions, labels |
| `--color-accent-solid` / `-hover` | `--blue-700` / `--blue-800` | `#1d4ed8` / `#1e3fae` | The one filled primary button per view, selected states |
| `--color-accent-text` | `--blue-700` | `#1d4ed8` | Links, link buttons, `summary` toggles |
| `--color-accent-subtle` | `--blue-50` | `#eef3ff` | Selected option, selected watchlist row, pressed chips |
| `--color-focus` / `--color-focus-halo` | `--blue-700` / `--blue-200` | `#1d4ed8` / `#bfd0fb` | 2px focus outline; 3px halo on the search input |
| `--color-bull` / `-subtle` | `--green-700` / `--green-50` | `#047857` / `#e8f6ef` | Up moves, bullish stance, live-data tag |
| `--color-bear` / `-subtle` | `--red-700` / `--red-50` | `#c4231c` / `#fdeeee` | Down moves, bearish stance, errors |
| `--color-neutral` / `-subtle` | `--amber-700` / `--amber-50` | `#995308` / `#fdf4e3` | Neutral stance, preview badge, warnings |
| `--color-class-{crypto,stock,etf,forex,commodity,index}` + `-bg` | violet, teal, indigo, fuchsia, olive, gray | see `:root` | Asset-class chips only |

Chart colours (`PriceChart.tsx` `COLORS` and inline values) follow the same meanings: candles `#059669` up and `#dc2626` down, close line `#1d4ed8`, SMA 20 `#b45309`, SMA 50 `#2563eb`, SMA 200 `#7c3aed`, Bollinger `#94a3b8`, VWAP `#0e7490`, levels in the bull, bear and neutral values, axis text `#556275` on white. Measured ratios for every declared text pair are in VALIDATION.md, computed from the token values. They were not measured in a rendered browser.

## Typography

- Family: system sans (`--font-sans`: ui-sans-serif, system-ui, Segoe UI, Roboto…). `--font-mono` remains declared but no longer used for figures. Numbers use `.num`, which sets `font-variant-numeric: tabular-nums`, so columns of prices line up. No web fonts are loaded.
- Scale, six sizes: `--fs-caption` 12, `--fs-ui` 14, `--fs-body` 16, `--fs-title` 20, `--fs-display` 28, `--fs-hero` 40 (h1 on screens 960px and wider only).
- Weights: 400 body, 500 labels and row names, 600 headings, values and tickers.
- Line height: 1.5 body, 1.15 headings. Letter spacing: -0.02em on 28px headings, -0.03em on the 40px hero. No tracked capitals and no uppercase transforms anywhere.
- Measure: `.prose` at 65ch, `.exec` at 75ch, hero lead at 56ch. Headings use `text-wrap: balance`, paragraphs `pretty`.

## Layout

- Spacing: 4px base (`--space-1` 4 through `--space-7` 48).
- Shell: `.shell` max 1240px, 16px side padding (24px from 720px).
- Landing (`.hero`): one column on phones, in this order: h1 and lead, search form, preview note, Markets, The swarm. From 960px it becomes two columns, `7fr` form and `5fr` side rail (Markets above The swarm).
- Header: sticky white bar, 56px, brand left, anchor nav right. Below 380px the Markets link is hidden, since the watchlist sits just under the form.
- Flow pages (`.flow`): single column, max 720px. Report (`.grid`): 12 columns from 1024px with `span-4/5/6/7/8/12`. TradingView chart is `span-8`, its rating `span-4`. One column below 1024px.
- Watchlist rows: `minmax(0,1fr) auto 4.75rem` grid. The ticker and class chip wrap inside the first column, so nothing scrolls sideways at 320px (checked in source; not rendered).

## Elevation and depth

Surfaces use shadow, not border: `--shadow-surface` (1px 7% navy ring plus two soft drops) on `.panel` and the method steps, and `--shadow-pop` on the search listbox. Borders are kept for structure: the header rule, dividers between rows, input and button outlines, and the selected horizon card (accent outline plus inset ring). The TradingView frame has no shadow of its own because it sits inside a panel.

## Shapes

`--radius-sm` 6px (rows, options, link targets), `--radius-md` 10px (buttons, inputs, horizon cards, notices, TradingView frame, method steps), `--radius-lg` 14px (panels). Chips, badges and meters are fully rounded pills.

## Components

- **Buttons** (`.btn`, `.btn-primary`, `.btn-ghost`, `.btn-block`): 44px min height (48px for the composer's main action). White outline buttons; one blue filled primary per view; ghost for "back". Press scales to 0.96.
- **Asset search** (`Composer.tsx`, `.combo*`): an ARIA combobox with a listbox. Arrow keys, Enter and Escape work. Results merge the built-in list with live Binance, CoinGecko and Yahoo search, debounced 300ms. Each option shows ticker, name, class chip and "Live data" or "CSV or demo". The hint below the field shows search progress, Coinbase pair-check state, errors (`role="alert"`) or the selected asset.
- **Horizon cards** (`.horizon-option`): visually hidden native radios with styled labels. Checked state is accent outline plus subtle fill; focus shows a 2px ring.
- **Class chip** (`.class-chip .class-{crypto|stock|etf|forex|commodity|index|other}`): 12px pill, tinted background with a dark label.
- **Markets watchlist** (`Markets.tsx`, `.watch`, `.watch-row`): each row is a native button with `aria-pressed` for the selected asset. It shows the last price and a daily change with a +/− sign in bull or bear colour. Shows "Loading", then a value or "n/a". Clicking a row puts the asset into the form.
- **Panels** (`.panel`, `.panel-head`): white surface; the head pairs a 20px h2 with a muted 14px note.
- **Notices** (`.notice`, `-warn`, `-error`): tinted backgrounds with a 3px left rule in the status colour.
- **TradingView embed** (`TradingView.tsx`): `advanced-chart` (light theme, daily) and `technical-analysis` widgets, injected as TradingView's official embed script into a labelled region. Used in the report and, behind a `details` toggle, in checkout.
- **Report pieces** (`Report.tsx`, `PriceChart.tsx`): verdict meter (bear to bull gradient in oklab), agent rows as `details` with a diverging score bar, pill chips for overlays (`aria-pressed`), SVG chart with keyboard reading.

## Do's and don'ts

- Do start a new page from `.shell` plus `.flow` or `.grid`, put content in `.panel`, and title it with `.panel-head`.
- Do use green and red only for direction, and add a sign or word next to them. Do use the blue accent only for interactive or selected things.
- Do show an asset's class with `.class-chip`. Don't invent a seventh class colour without adding a token pair to `:root`.
- Don't add a border to a shadowed panel, nest panels, or add a second filled button to a view.
- Don't add font sizes outside the six tokens or uppercase labels above headings.
- Recipe for one more page: add a `Stage` in `App.tsx`, render `<section className="flow">` with `Stepper` and an `h1#flow-title`, place facts in a `.panel` with `.summary-list`, put the single next step in `.actions` with one `.btn-primary`, and use `.notice` for state.
