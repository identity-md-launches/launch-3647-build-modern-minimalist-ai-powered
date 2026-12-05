# Validation and Better Interface review (revision 4)

Revision 4 has two parts. It reworks the site into a light financial theme where colour is used by concept (direction and asset class). It also fixes asset recognition and data coverage, so the swarm studies stocks, ETFs, indices, futures and long-tail crypto on live data instead of CSV or demo prices. Earlier revisions' records are in git history (commit `0c91574` and before).

## 1. Scope and assumptions

- Surfaces reviewed: landing (header, hero, search composer, Markets watchlist, agent roster, method, pricing and data), checkout (data source text, TradingView preview toggle), progress, and the report (chart recolour, new TradingView chart and rating panels).
- Export: `dist/` built by `npm run build` with `base: "./"`.
- Inferred choices: "white mode" means a light theme only, with no dark toggle. "Use the color concept" means colour carries one meaning each: green/red/amber for direction and stance, one blue for interaction, one hue per asset class. "TradingView or something similar" means TradingView's official embed widgets for display and outside cross-check. The swarm's own scores still come from raw daily bars, because TradingView widgets expose no data to the page.
- Data sources added: Binance market-data mirror (keyless, CORS `*`, verified with curl), CoinGecko search (CORS `*`), and Yahoo Finance chart and search through a relay. Default relay: public allorigins. Operator relay: `proxy/market-relay.worker.js`.
- Exclusions: no wallet, no backend in the export, nothing deployed on chain.

## 2. Coverage (six domains)

| Domain | Status | Evidence |
| --- | --- | --- |
| Accessibility | Checked (source + jsdom) | Native buttons for watchlist rows with `aria-pressed`; combobox/listbox roles retained; search progress in `role="status"`; Markets panel is a named region; signed change text, so colour is never the only cue; 2px focus outline token `--color-focus` `#1d4ed8`; skip link kept; reduced-motion rule kept. **Not performed:** screen-reader session, keyboard walk in a real browser, visible focus over every background. |
| Layout | Checked (source) | Form-first hero; 7/5 two-column grid from 960px; watchlist grid with `minmax(0,1fr)`; header link dropped below 380px. **Not performed:** rendered overflow at 320/390/1440 and the 390px first-screen screenshot (probe could not launch a browser). |
| Writing | Checked | h1 "Institutional market reports, on demand" (5 words) plus one lead line; verb-first buttons kept; relay disclosed in checkout, data notes and the data section; errors say what failed and offer retry. |
| Typography | Checked (source + script) | Six font-size tokens only (`static-checks.mjs` lists exactly `--fs-caption … --fs-hero`); tabular numerals; letter spacing only -0.02em/-0.03em on 28/40px headings; no uppercase transforms; no em dashes or emoji in component text. |
| Colors | Checked (computed from declared tokens) | 34 text/background pairs computed from hex token values, all at 4.5:1 or better (lowest: bull `#047857` on `#e8f6ef` 4.93:1, bull on `#eef3ff` 4.94:1, commodity chip 5.02:1, SMA 20 label 5.02:1). **Not verified:** rendered pairs in a browser, including text over the TradingView iframes, which TradingView styles. |
| UI | Checked (source) | Panels use shadow only (no border plus shadow); one filled primary per view; press scale 0.96 kept; no `transition: all`; TradingView frames have no chrome of their own. |

## 3. Findings and fixes

| # | Sev | Location | Finding | Fix | Recheck |
| --- | --- | --- | --- | --- | --- |
| 1 | HIGH | `src/data/catalog.ts` (old `noFeed` entries), `src/data/providers.ts` loader | Stocks, ETFs, indices and commodities had no live feed, and long-tail coins and unknown tickers were unrecognised, so the swarm ran on CSV or simulated data for most assets | Added Binance and Yahoo loaders (`src/data/providers.ts:255-292`), live search (`src/data/markets.ts` `searchMarkets`), catalog entries with Yahoo and TradingView symbols (`catalog.ts:34-80`), and `customAsset` routing any ticker to Yahoo | `src/data/markets.test.ts` 6/6, `src/components/markets.test.tsx` 2/2 |
| 2 | MEDIUM | `src/components/PriceChart.tsx:260,286` | Dark-theme literals (label halo `#11161f`, pale grid, light text) would draw dark halos and invisible grid lines on white | Recoloured every chart literal to light values with the same meanings | Label colours computed ≥ 5.02:1 on white |
| 3 | MEDIUM | `src/styles.css:166` | Panels need depth on a white page; border plus shadow would double the chrome | `.panel` uses `--shadow-surface` only | Source check |
| 4 | MEDIUM | `src/components/Landing.tsx` (old inline `style` on h2s) | Inline styles bypassed the type tokens | Moved to `.prose h2` (`styles.css:441`) and `.strong` | Source check |
| 5 | MEDIUM | `src/components/Markets.tsx:47,54` | A watchlist coloured only red and green would rely on colour | Signed `+`/`−` text plus colour; rows are native buttons with `aria-pressed` | jsdom test asserts the text and classes |
| 6 | MEDIUM | `src/App.tsx:94-98` | First-screen copy budget and hero rule | 5-word h1, one lead line, preview note shortened to 5 words and moved under the form | Not rendered; source word count only |
| 7 | MEDIUM | `src/data/markets.ts:33` | The public relay intermittently returns 522 (seen for GC=F) | One automatic retry, then an error naming the relay, with retry and simulated fallback in Progress | Unit-tested parsing; retry path not live-tested |
| 8 | LOW | `src/styles.css:494` | Header with three links risks overflowing at 320px | Markets link hidden below 380px | Not rendered |
| 9 | LOW | `public/og-image.png` | Share image was dark-themed | Redrawn by `scripts/og-image.mjs` in the light palette (viewed) | Image viewed |
| 10 | LOW | `src/styles.css:112` | Monospace figures read as code in a light finance UI | `.num` uses tabular sans numerals | Source check |

## 4. Verification (final build, after the last source change)

| Command | Result |
| --- | --- |
| `npm ci` | exit 0 |
| `npm run typecheck` (`tsc --noEmit`) | exit 0 |
| `npm test` (vitest, jsdom) | 41 passed, 0 failed, 6 files |
| `npm run build` | built; `dist/index.html` uses `./assets/index-*.js`, `./assets/index-*.css`, `./favicon.svg`; og:image `./og-image.png`; 0 absolute asset URLs |
| `node test/scratch/static-checks.mjs` | 34/34 contrast pairs ≥ 4.5:1; 6 font sizes; 0 uppercase; 0 `transition: all`; 0 em dashes; title, icon, description, og:title, og:image present |
| `node .imd/reads/skills/design-critic/scripts/taste.mjs --out test/scratch/taste` | **Did not run.** First attempt: Playwright not found. Installed `playwright@1` and Chromium under `/tmp`, outside the repo. Second attempt: `browserType.launch` failed with `libglib-2.0.so.0: cannot open shared object file`. No root or apt sources to install system libraries. No screenshots exist. |
| `curl` with an `Origin` header | Binance `/klines`, `/ticker/24hr?symbols=…`, `/ticker/price`: 200 with `access-control-allow-origin: *`. CoinGecko `/search`: 200, CORS `*`. Yahoo chart (AAPL, MC.PA) and search ("toyota") via allorigins: 200 with CORS. Yahoo GC=F via allorigins: one 522. Yahoo direct and Nasdaq API: no CORS header, so the relay is needed. |

Interaction tests (jsdom, not a real browser):

- Watchlist renders Binance and Yahoo quotes, formats `91,235`, `+1.50%` (bull) and `−2.25%` (bear), and clicking NVDA fills the combobox and marks the row pressed.
- Continuing shows the Yahoo relay source and the TradingView toggle.
- Typing "render" finds RENDER/USDT (CoinGecko name to Binance pair) and RNDR.L (Yahoo, London).
- Picking the coin routes checkout to Binance.
- The CSV path still works with `VITE_MARKET_DATA_URL=off`.
- Every earlier payment, pair-lookup, progress and report test still passes.

## 5. Completion

**Incomplete for the rendered checks; complete for source, build, typecheck and interaction tests.** The production export, source, lockfile and docs are delivered, and the data coverage fix is unit and interaction tested. Remaining limitations:

- No browser rendered the export, so the 390px first screen, overflow at 320/390/1440, rendered contrast, console and resource errors, and the TradingView iframes are unverified. A reviewer with a working Chromium should run `taste.mjs`.
- The default Yahoo relay is a public third party: intermittent, with no uptime promise, and it sees requested tickers. Deploy `proxy/market-relay.worker.js` and set `VITE_MARKET_DATA_URL` for production.
- TradingView widgets load third-party script and iframes from `s3.tradingview.com` and are styled by TradingView. Their rating is shown as an outside opinion and is not merged into the swarm score.
