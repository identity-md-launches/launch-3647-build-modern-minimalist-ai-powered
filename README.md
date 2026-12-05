# Quorum: ten-agent market reports

A static single-page site. Search any stock, crypto asset, ETF, forex pair, commodity or ticker, pick an investment horizon, pay, watch ten specialist agents analyze it, and get an interactive report with a verdict, agent scores, a chart with overlays, bull/base/bear scenario paths, setups, catalysts, an executive summary and a downloadable PDF.

Built with Vite, React 18 and TypeScript. The production export is committed in `dist/` with relative asset URLs (`base: "./"`), so it works from any static host or a gateway subpath.

## Install, preview, rebuild

```bash
npm ci              # install from package-lock.json
npm run dev         # local dev server
npm run build       # tsc --noEmit, then vite build into dist/
npm run preview     # serve the built dist/ locally
npm run typecheck   # TypeScript only
npm test            # vitest unit tests (src/**/*.test.ts)
```

After changing source, run `npm run build` and commit `dist/` with the source.

## Operator settings

Set these as environment variables at build time (see `src/config.ts`):

| Variable | Default | Effect |
| --- | --- | --- |
| `VITE_REPORT_PRICE_USD` | `4` | Price shown in the composer, checkout and pricing section. |
| `VITE_PAYMENT_LINK` | empty | Your hosted checkout URL (for example a Stripe Payment Link). When it is empty, the site says checkout is offline and runs reports as free previews. |

A static site cannot verify a payment. With a payment link set, the user pays in a new tab and then starts the analysis. Enforcing payment needs a backend or webhook, which this build does not have.

## Data and agents

- **Crypto:** Coinbase Exchange public API (daily candles, level-2 order book, BTC or ETH as the benchmark). Keyless and CORS-enabled.
- **Forex:** ECB daily reference rates through `api.frankfurter.dev`. These are closing rates only, so volume, candle and intraday measures are marked unavailable.
- **Stocks, ETFs, commodities, indices and custom tickers:** no keyless browser-accessible feed exists, so the user imports a daily CSV (Date, Close; Open/High/Low/Volume optional) or previews with simulated prices. Simulated prices are labelled in the report header, the challenges, the PDF and the footer note.
- **Agents** (`src/analysis/agents.ts`) are deterministic quantitative models that run in the browser: price action, volume and participation, technical indicators, chart patterns, multi-timeframe, market context, fundamentals/news, sentiment, order flow and risk management. The **orchestrator** (`src/analysis/orchestrator.ts`) weights them by horizon and confidence, lists consensus and disagreements, raises challenges, and builds the scenario envelopes (random walk at current volatility, not a forecast). There is no LLM call and no news or fundamentals feed, so that agent abstains and says so.

## Validation (final build)

| Check | Command | Result |
| --- | --- | --- |
| Typecheck | `npm run typecheck` | exit 0 |
| Unit tests | `npm test` | 9/9 passed |
| Production build | `npm run build` | built; `dist/index.html` references `./assets/…` and `./favicon.svg` |
| Interaction tests | Playwright script run against `dist/` served under `/ipfs/site/` (kept in the uncommitted scratch folder) | 23/23 passed |
| Design probe | `node .imd/reads/skills/design-critic/scripts/taste.mjs` | 16/16 checks passed |

The interaction tests covered the 390px first screen (the main button ends at 663px), the empty-search error, combobox selection, the horizon radios, checkout with the start button disabled until a data source is ready, the simulated AAPL flow, an agent row expanding, the PDF download (a real `%PDF-` file of 44 KB), a live ETH report from Coinbase at 1440px, chart hover reaching the scenario zone, overlay and range toggles, keyboard Home on the chart, a live EUR/USD report at 320px, the Coinbase 503 error path with retry and simulated fallback, CSV import, and "Analyze another asset". There was no horizontal scroll at 320 or 390 and no console errors. Full details and limitations are in [VALIDATION.md](VALIDATION.md). Design system: [DESIGN.md](DESIGN.md).

## Limitations

- The taste probe measures only the landing view. The report views were checked with Playwright screenshots and the overflow checks above, in Chromium only. WebKit was not run.
- Live data depends on Coinbase and Frankfurter staying reachable and CORS-enabled. If they fail, the error state offers retry or simulated data.
- Not investment advice. Scenario paths are not predictions.
