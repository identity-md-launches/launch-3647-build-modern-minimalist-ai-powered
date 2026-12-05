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


## Revision 2: operator settings, engine labelling and checks

### Build-time settings (all optional, set as Vite env vars before `npm run build`)

| Variable | Effect |
| --- | --- |
| `VITE_AGENT_INFERENCE_URL` | HTTPS URL of an operator-run inference proxy that holds the model keys and accepts an OpenAI-style body `{model, messages}`, answering `{choices:[{message:{content}}]}` or Anthropic-style `{content:[{text}]}`. When set, each of the ten specialists is reviewed by its own model, in parallel, and an orchestrator model writes the synthesis. Each agent row and the PDF name the model used. Without it the site is labelled **Quantitative research preview** in the page, the report, the PDF and the HTML metadata (title, description, og:title), and no AI model is called. |
| `VITE_AGENT_MODELS` | JSON object mapping agent id (`price`, `volume`, `technical`, `patterns`, `mtf`, `context`, `fundamentals`, `sentiment`, `flow`, `risk`, `orchestrator`) to a model id. Defaults rotate the specialists across `claude-sonnet-5-5`, `claude-haiku-5-5` and `claude-fable-5-2`, with `claude-opus-5-5` as orchestrator. |
| `VITE_PAYMENT_LINK` | Hosted checkout URL (for example a Stripe Payment Link). The report's order id is appended as `client_reference_id`. |
| `VITE_PAYMENT_VERIFY_URL` | HTTPS endpoint the operator runs: `GET <url>?order=<id>` answers `{"order":"<id>","paid":true|false}` from the payment provider's own record (for example a webhook store). Paid checkout is enabled only when both payment variables are set. Opening the checkout tab never starts an analysis. Until the provider confirms that exact order, the page shows "Payment not confirmed" and offers a new checkout. |
| `VITE_REPORT_PRICE_USD` | Report price, default 4. |

Without payment settings the flow is labelled as a free preview: "Continue to free preview", "Set up your free preview", "Total today $0.00", and the step is called "Preview setup". The planned $4.00 price stays in the Pricing section.

### Checks run for this revision

The machine's root disk was full (0–30 MB free, filled by other workloads), so `npm ci` in the repository failed partway. Install, typecheck, tests and build therefore ran in a RAM-disk copy of the same source (`/dev/shm`), and the built `dist/` was copied back:

- `npm ci`: succeeded in the RAM-disk copy
- `tsc --noEmit`: no errors
- `vitest run`: 3 files, 22 tests passed (`src/analysis/analysis.test.ts`, `src/analysis/revision.test.ts`, `src/components/flow.test.tsx`)
- `npm run build`: succeeded, 1.1 MB export with relative `./assets/` URLs

To repeat on a normal machine: `npm ci && npm run typecheck && npm test && npm run build`.


## Revision 3: payment resume, live progress, pair lookup, chart labels, coverage labels

Checks run for this revision, in the repository after `npm ci`:

| Check | Command | Result |
| --- | --- | --- |
| Typecheck | `npm run typecheck` | passed |
| Unit and interaction tests | `npm test` | 33/33 passed (4 files, including `src/components/findings.test.tsx`) |
| Production build | `npm run build` | passed, relative `./assets/` URLs |
| Design probe | `node .imd/reads/skills/design-critic/scripts/taste.mjs --out test/scratch/taste` | 16/16 checks passed at 320/390/1440 |
| Rendered checks at 390×844 (Chromium) | scratch Playwright script against `dist/` | 7/7 passed |

What changed for visitors:

- A confirmed payment now lasts until its report is delivered. If an analysis fails, Back reopens data setup with **Resume paid analysis**, and no second payment is taken.
- An imported CSV with fewer than 60 daily bars is refused before payment.
- Each agent row in the progress view shows that agent's own status and score. The orchestrator reads "Cross-checking" while its synthesis runs. The bar reaches 100% only when the report is ready.
- While Coinbase is still being checked for a typed pair such as BTC/EUR, the search will not fall back to CSV.
- Equal support and resistance levels share one chart label.
- Statistics computed from less than a year of data say how much data they used.
- The report and PDF name the model that wrote an AI synthesis.

Details are in [VALIDATION.md](VALIDATION.md).
