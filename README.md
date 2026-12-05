# Quorum: ten-agent market reports

A static single-page site. Search any stock, ETF, index, futures contract, crypto asset or forex pair, pick an investment horizon, watch ten specialist agents analyze it, and get an interactive report: verdict, agent scores, a chart with overlays, bull/base/bear scenario paths, setups, catalysts, an executive summary, an embedded TradingView chart with TradingView's own technical rating, and a downloadable PDF.

Built with Vite, React 18 and TypeScript. The production export is committed in `dist/` with relative asset URLs (`base: "./"`), so it works from any static host, an IPFS gateway subpath or an ENS name. The interface is a light, financial-terminal style theme; see [DESIGN.md](DESIGN.md).

## Install, preview, rebuild

```bash
npm ci              # install exactly what package-lock.json pins
npm run dev         # local dev server with hot reload
npm run build       # tsc --noEmit, then vite build into dist/
npm run preview     # serve the built dist/ locally (http://localhost:4173)
npm run typecheck   # TypeScript only
npm test            # vitest: unit and jsdom interaction tests (src/**/*.test.ts[x])
node scripts/og-image.mjs   # optional: redraw public/og-image.png (no dependencies)
```

After changing source, run `npm run build` and commit `dist/` with the source. The publisher serves the committed `dist/` as it is and does not rebuild.

## Does the swarm study every asset?

Yes. All ten agents and the orchestrator run on every asset you pick, using the same timestamped daily bars. What changes from one asset to the next is which data reaches them, and earlier builds had a gap there: only Coinbase crypto and ECB forex had live feeds, so stocks, ETFs, indices, commodities and most altcoins fell back to CSV import or simulated prices. This revision closes that gap:

| Asset | Source in this build | Order book | Benchmark |
| --- | --- | --- | --- |
| Major crypto (BTC, ETH, SOL…) | Coinbase Exchange daily candles | Coinbase level 2 | BTC or ETH |
| Any other coin or pair (PEPE, RENDER, SOL/EUR…) | Binance spot daily candles via `data-api.binance.vision` (keyless, CORS) | Binance depth | BTC or ETH in the same quote |
| Stocks on any exchange, ETFs, funds, indices (^GSPC, ^N225), futures (GC=F, CL=F) | Yahoo Finance daily bars (2 years) through a relay | none | S&P 500 (Nasdaq 100 for the S&P itself) |
| Forex pairs | ECB reference rates via Frankfurter | none | none |
| Anything else | CSV import or labelled simulated preview | none | none |

**Recognition.** The search box combines the built-in list with live search across Binance's full symbol list, CoinGecko (coin names such as "render network") and Yahoo Finance search (company names on any exchange, such as "Toyota" or "LVMH"). Every result has a TradingView symbol, so the checkout step can show the TradingView chart before you start. Each report also embeds TradingView's advanced chart and its technical-analysis rating as an outside cross-check. That rating is not part of the swarm's score.

**Relay.** Yahoo Finance sends no CORS headers, so a static page must reach it through a relay. By default the site uses the public `api.allorigins.win` relay and says so in checkout, the data notes, the report and the PDF. Public relays time out now and then: the site retries once, then shows an error with retry and simulated fallback. For production, deploy `proxy/market-relay.worker.js`, a Cloudflare Worker that forwards only Yahoo chart and search GETs, and set `VITE_MARKET_DATA_URL`.

## Operator settings

All optional, set as Vite env vars before `npm run build` (see `src/config.ts`):

| Variable | Default | Effect |
| --- | --- | --- |
| `VITE_MARKET_DATA_URL` | public allorigins relay | Your own relay for Yahoo Finance: a prefix the encoded Yahoo URL is appended to (for example `https://quorum-relay.example.workers.dev/?url=`) or a template containing `{url}`. `off` disables Yahoo, and listed instruments fall back to CSV import or a simulated preview. |
| `VITE_AGENT_INFERENCE_URL` | empty | HTTPS URL of an operator-run inference proxy holding the model keys (OpenAI-style `{model, messages}` body). When set, each specialist is reviewed by its own model and an orchestrator model writes the synthesis. When empty, the site is labelled **Quantitative research preview** and no AI model is called. |
| `VITE_AGENT_MODELS` | rotating Claude models | JSON object mapping agent id (plus `orchestrator`) to a model id. |
| `VITE_PAYMENT_LINK` | empty | Hosted checkout URL; the order id is appended as `client_reference_id`. |
| `VITE_PAYMENT_VERIFY_URL` | empty | `GET <url>?order=<id>` answers `{"order":"<id>","paid":true|false}` from the provider's record. Paid checkout is on only when both payment variables are set; otherwise reports run as free previews. |
| `VITE_REPORT_PRICE_USD` | `4` | Report price. |

## Validation (final build of this revision)

| Check | Command | Result |
| --- | --- | --- |
| Typecheck | `npm run typecheck` | exit 0 |
| Unit and interaction tests | `npm test` | 41/41 passed in 6 files |
| Production build | `npm run build` | built in about 0.6 s; `dist/index.html` references `./assets/…`, `./favicon.svg`, `./og-image.png` |
| Static design checks | `node test/scratch/static-checks.mjs` (scratch, not committed) | 34/34 token contrast pairs at 4.5:1 or better, 6 font sizes, no all-caps, no em dashes, share tags present, 0 absolute asset URLs |
| Design probe | `taste.mjs` | **not run**: Playwright installed, but Chromium could not launch on this machine (`libglib-2.0.so.0` and other system libraries missing, no root) |
| Live endpoints | `curl` with an `Origin` header | Binance klines, 24h tickers and symbol list answer with `access-control-allow-origin: *`. Yahoo chart and search through allorigins answered 200 for AAPL, MC.PA and "toyota", and one GC=F request returned 522 |

The jsdom interaction tests cover: the watchlist showing live quotes with signed, coloured changes and filling the form on click; broad search finding a coin (RENDER/USDT via CoinGecko and Binance) and a London share (RNDR.L via Yahoo); checkout naming the right source and offering the TradingView chart; Yahoo parsing (null closes skipped, zero volume treated as unavailable); Binance and Yahoo loaders with benchmark and order book; and all earlier flows (payment, CSV, pair lookup, progress, report, PDF data). Full details: [VALIDATION.md](VALIDATION.md).

## Limitations

- No rendered browser check ran for this revision. Screenshots, rendered contrast, overflow at 320/390/1440 and the TradingView iframes are unverified in a real browser. See VALIDATION.md.
- The public relay is a third party with no uptime promise, and it sees which tickers are requested. Operators should deploy their own relay.
- Yahoo, Binance, Coinbase, CoinGecko and TradingView can change or rate-limit their public endpoints. Binance spot data is not available to some regions through `api.binance.com`, which is why the site uses the `data-api.binance.vision` market-data mirror.
- Gold and silver use COMEX front-month futures (GC=F, SI=F) as the spot proxy, and the asset name says so.
- No fundamentals, news or options feed is connected, so those agents abstain and say so. Not investment advice. Scenario paths are not predictions.
