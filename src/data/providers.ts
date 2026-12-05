import type { Asset, Candle, MarketData, OrderBookSnapshot } from "./types";
import { cryptoName, pairParts } from "./catalog";
import { fetchBinanceBook, fetchBinanceCandles, fetchYahooCandles } from "./markets";
import { publicRelay } from "../config";

const DAY = 86400;

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, { signal, headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`${new URL(url).host} answered ${res.status}`);
  return (await res.json()) as T;
}

/* ---------- Coinbase Exchange (public, keyless, CORS enabled) ---------- */

type CbCandle = [number, number, number, number, number, number]; // time, low, high, open, close, volume

export async function fetchCoinbaseCandles(productId: string, signal?: AbortSignal): Promise<Candle[]> {
  const base = `https://api.exchange.coinbase.com/products/${encodeURIComponent(productId)}/candles?granularity=86400`;
  const rows = await getJson<CbCandle[]>(base, signal);
  if (!Array.isArray(rows) || rows.length === 0) throw new Error(`No candles returned for ${productId}`);
  // Coinbase returns at most 300 daily candles per request; one older page completes a full year.
  // That page is optional: without it the report states that full-year history is unavailable.
  let older: CbCandle[] = [];
  if (rows.length >= 300) {
    const first = Math.min(...rows.map((r) => r[0]));
    const end = new Date((first - DAY) * 1000).toISOString();
    const start = new Date((first - 120 * DAY) * 1000).toISOString();
    older = await getJson<CbCandle[]>(`${base}&start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}`, signal).catch((e) => {
      if (signal?.aborted) throw e;
      return [];
    });
    if (!Array.isArray(older)) older = [];
  }
  const byT = new Map<number, Candle>();
  [...older, ...rows].forEach(([t, l, h, o, c, v]) => byT.set(t, { t, o, h, l, c, v }));
  return [...byT.values()].sort((a, b) => a.t - b.t);
}

interface CbProduct { id: string; base_currency: string; quote_currency: string; status: string; trading_disabled?: boolean }

const productCache = new Map<string, Promise<PairLookup>>();

/**
 * Looks a typed pair up in the Coinbase Exchange product catalog. Resolves to a
 * live-data asset when the product exists and is online, otherwise null.
 */
/** Result of a Coinbase product lookup: found, reported unavailable, or the lookup itself failed. */
export type PairLookup = { status: "found"; asset: Asset } | { status: "unavailable" } | { status: "error"; message: string };

export function resolveCoinbasePair(query: string, signal?: AbortSignal): Promise<PairLookup> {
  const parts = pairParts(query);
  if (!parts) return Promise.resolve({ status: "unavailable" });
  const id = `${parts.base}-${parts.quote}`;
  const hit = productCache.get(id);
  if (hit) return hit;
  const p = getJson<CbProduct>(`https://api.exchange.coinbase.com/products/${encodeURIComponent(id)}`, signal)
    .then((prod): PairLookup => {
      if (!prod || prod.status !== "online" || prod.trading_disabled) return { status: "unavailable" };
      const base = prod.base_currency.toUpperCase();
      const quote = prod.quote_currency.toUpperCase();
      return {
        status: "found",
        asset: {
          symbol: `${base}/${quote}`,
          name: `${cryptoName(base)} / ${cryptoName(quote)}`,
          assetClass: "Crypto", feed: "coinbase", feedId: prod.id, quote, tv: `COINBASE:${base}${quote}`,
        },
      };
    })
    .catch((e): PairLookup => {
      // A 404 means Coinbase does not list the product; anything else may be transient.
      if (e instanceof Error && / answered 404$/.test(e.message)) return { status: "unavailable" };
      productCache.delete(id);
      return { status: "error", message: e instanceof Error ? e.message : String(e) };
    });
  productCache.set(id, p);
  return p;
}

interface CbBook { bids: [string, string, number][]; asks: [string, string, number][] }

export async function fetchCoinbaseBook(productId: string, signal?: AbortSignal): Promise<OrderBookSnapshot> {
  const book = await getJson<CbBook>(
    `https://api.exchange.coinbase.com/products/${encodeURIComponent(productId)}/book?level=2`,
    signal,
  );
  return summariseBook(
    book.bids.map(([p, s]) => [Number(p), Number(s)]),
    book.asks.map(([p, s]) => [Number(p), Number(s)]),
  );
}

export function summariseBook(bids: [number, number][], asks: [number, number][]): OrderBookSnapshot {
  const bestBid = bids[0]?.[0] ?? 0;
  const bestAsk = asks[0]?.[0] ?? 0;
  const mid = (bestBid + bestAsk) / 2;
  const within = (p: number) => Math.abs(p - mid) / mid <= 0.01;
  const depth = (rows: [number, number][]) => rows.filter(([p]) => within(p)).reduce((s, [p, q]) => s + p * q, 0);
  return {
    bidDepth: depth(bids),
    askDepth: depth(asks),
    spreadPct: mid ? ((bestAsk - bestBid) / mid) * 100 : 0,
    mid,
    fetchedAt: Date.now(),
  };
}

/* ---------- Frankfurter (ECB reference rates, keyless, CORS enabled) ---------- */

interface FxSeries { rates: Record<string, Record<string, number>> }

export async function fetchFxCandles(pair: string, signal?: AbortSignal): Promise<Candle[]> {
  const [base, quote] = pair.split("/");
  const start = new Date(Date.now() - 430 * DAY * 1000).toISOString().slice(0, 10);
  const data = await getJson<FxSeries>(
    `https://api.frankfurter.dev/v1/${start}..?from=${base}&to=${quote}`,
    signal,
  );
  const days = Object.keys(data.rates ?? {}).sort();
  if (days.length === 0) throw new Error(`No reference rates for ${pair}`);
  const out: Candle[] = [];
  let prev: number | null = null;
  for (const d of days) {
    const c = data.rates[d][quote];
    if (typeof c !== "number") continue;
    const o = prev ?? c;
    out.push({ t: Date.parse(`${d}T00:00:00Z`) / 1000, o, h: Math.max(o, c), l: Math.min(o, c), c, v: null });
    prev = c;
  }
  return out;
}

/* ---------- CSV import (Yahoo, Stooq, broker exports) ---------- */

export function parseCsv(text: string): Candle[] {
  return parseCsvDetailed(text).candles;
}

/**
 * Parses daily bars and reports whether open, high and low were present. When they
 * are absent the candles carry the close in o/h/l for arithmetic only.
 */
export function parseCsvDetailed(text: string): { candles: Candle[]; rangeAvailable: boolean } {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) throw new Error("The file needs a header row and at least one data row.");
  const sep = lines[0].includes(";") && !lines[0].includes(",") ? ";" : ",";
  const head = lines[0].split(sep).map((h) => h.trim().toLowerCase().replace(/"/g, ""));
  const col = (...names: string[]) => head.findIndex((h) => names.includes(h));
  const iDate = col("date", "time", "timestamp", "datetime");
  const iClose = col("close", "adj close", "adj_close", "price", "last");
  const iOpen = col("open");
  const iHigh = col("high");
  const iLow = col("low");
  const iVol = col("volume", "vol");
  if (iDate < 0 || iClose < 0) throw new Error("Columns named Date and Close are required.");
  const out: Candle[] = [];
  let observedRange = 0;
  for (const line of lines.slice(1)) {
    const cells = line.split(sep).map((c) => c.trim().replace(/"/g, ""));
    const rawDate = cells[iDate];
    const asNum = Number(rawDate);
    const ms = Number.isFinite(asNum) && rawDate !== "" ? (asNum > 1e11 ? asNum : asNum * 1000) : Date.parse(rawDate);
    const c = Number(cells[iClose]);
    if (!Number.isFinite(ms) || !Number.isFinite(c) || c <= 0) continue;
    const num = (i: number) => (i >= 0 && Number.isFinite(Number(cells[i])) && cells[i] !== "" ? Number(cells[i]) : null);
    if (num(iOpen) !== null && num(iHigh) !== null && num(iLow) !== null) observedRange++;
    const o = num(iOpen) ?? c;
    const h = Math.max(num(iHigh) ?? Math.max(o, c), o, c);
    const l = Math.min(num(iLow) ?? Math.min(o, c), o, c);
    out.push({ t: Math.floor(ms / 1000), o, h, l, c, v: num(iVol) });
  }
  if (out.length < 30) throw new Error(`Only ${out.length} usable rows. At least 30 daily bars are needed.`);
  out.sort((a, b) => a.t - b.t);
  return { candles: out, rangeAvailable: observedRange === out.length };
}

/* ---------- Simulated demo series (clearly labelled, never presented as market data) ---------- */

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
function rng(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function simulateCandles(symbol: string, bars = 320, now = Date.now()): Candle[] {
  const r = rng(hash(symbol));
  const gauss = () => Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r());
  const end = Math.floor(now / 1000 / DAY) * DAY;
  let price = 20 + r() * 380;
  let drift = (r() - 0.45) * 0.002;
  const vol = 0.012 + r() * 0.018;
  const out: Candle[] = [];
  for (let i = bars - 1; i >= 0; i--) {
    if (r() < 0.02) drift = (r() - 0.48) * 0.003;
    const o = price;
    const c = Math.max(0.5, o * Math.exp(drift + vol * gauss()));
    const h = Math.max(o, c) * (1 + Math.abs(gauss()) * vol * 0.5);
    const l = Math.min(o, c) * (1 - Math.abs(gauss()) * vol * 0.5);
    const v = Math.round(1e6 * (0.6 + r()) * (1 + Math.abs(c - o) / o / vol));
    out.push({ t: end - i * DAY, o, h, l, c, v });
    price = c;
  }
  return out;
}

/* ---------- Loader ---------- */

export interface LoadOptions {
  mode: "live" | "csv" | "simulated";
  csvText?: string;
  csvName?: string;
  signal?: AbortSignal;
}

export async function loadMarketData(asset: Asset, opts: LoadOptions): Promise<MarketData> {
  const fetchedAt = Date.now();
  if (opts.mode === "csv") {
    const { candles, rangeAvailable } = parseCsvDetailed(opts.csvText ?? "");
    const notes = ["Prices come from the file you imported and were not checked against an exchange."];
    if (!rangeAvailable) notes.push("Open, high and low were absent from the imported file, so the chart shows closing prices only and candlestick and close-location signals were skipped.");
    return { asset, candles, mode: "csv", rangeAvailable, source: `Your file ${opts.csvName ?? ""}`.trim(), fetchedAt, notes };
  }
  if (opts.mode === "simulated") {
    return {
      asset, candles: simulateCandles(asset.symbol), mode: "simulated", rangeAvailable: true, source: "Simulated series", fetchedAt,
      notes: ["Simulated prices generated in your browser to preview the report. They are not market data for this asset."],
    };
  }
  if (asset.feed === "coinbase" && asset.feedId) {
    // Benchmark in the same quote currency as the asset where Coinbase lists it.
    const [base, quote = asset.quote ?? "USD"] = asset.feedId.split("-");
    const benchId = base === "BTC" ? `ETH-${quote}` : `BTC-${quote}`;
    const [candles, bench, book] = await Promise.all([
      fetchCoinbaseCandles(asset.feedId, opts.signal),
      fetchCoinbaseCandles(benchId, opts.signal).catch(() => null),
      fetchCoinbaseBook(asset.feedId, opts.signal).catch(() => null),
    ]);
    const notes = [] as string[];
    if (!bench) notes.push("Benchmark series could not be loaded, so relative strength is unavailable.");
    if (!book) notes.push("Order book snapshot could not be loaded, so order flow is unavailable.");
    return {
      asset, candles, mode: "live", rangeAvailable: true, source: `Coinbase Exchange daily candles (${asset.feedId})`, fetchedAt,
      benchmark: bench ? { symbol: benchId.replace("-", "/"), candles: bench } : undefined,
      book: book ?? undefined, notes,
    };
  }
  if (asset.feed === "binance" && asset.feedId) {
    const quote = asset.quote ?? "USDT";
    const benchId = asset.feedId.startsWith("BTC") ? `ETH${quote}` : `BTC${quote}`;
    const [candles, bench, raw] = await Promise.all([
      fetchBinanceCandles(asset.feedId, opts.signal),
      fetchBinanceCandles(benchId, opts.signal).catch(() => null),
      fetchBinanceBook(asset.feedId, opts.signal).catch(() => null),
    ]);
    const notes = [] as string[];
    if (!bench) notes.push("Benchmark series could not be loaded, so relative strength is unavailable.");
    if (!raw) notes.push("Order book snapshot could not be loaded, so order flow is unavailable.");
    return {
      asset, candles, mode: "live", rangeAvailable: true, source: `Binance spot daily candles (${asset.feedId})`, fetchedAt,
      benchmark: bench ? { symbol: `${benchId.slice(0, 3)}/${quote}`, candles: bench } : undefined,
      book: raw ? summariseBook(raw.bids, raw.asks) : undefined, notes,
    };
  }
  if (asset.feed === "yahoo" && asset.feedId) {
    // Equities and ETFs are measured against the S&P 500; the index itself against the Nasdaq 100.
    const benchSym = asset.feedId === "^GSPC" ? "^NDX" : "^GSPC";
    const [main, bench] = await Promise.all([
      fetchYahooCandles(asset.feedId, opts.signal),
      fetchYahooCandles(benchSym, opts.signal).catch(() => null),
    ]);
    const notes = [] as string[];
    if (publicRelay) notes.push("Daily bars were fetched through a public relay (allorigins) because Yahoo Finance does not allow direct browser requests. The operator can set its own relay.");
    if (!main.hasVolume) notes.push("This series reports no traded volume, so volume-based signals were skipped.");
    if (!bench) notes.push("Benchmark series could not be loaded, so relative strength is unavailable.");
    notes.push("No order book is available for this instrument, so order flow is unavailable.");
    return {
      asset: { ...asset, quote: asset.quote ?? main.currency }, candles: main.candles, mode: "live", rangeAvailable: true,
      source: `Yahoo Finance daily bars (${asset.feedId}${main.currency ? `, ${main.currency}` : ""})`, fetchedAt,
      benchmark: bench ? { symbol: benchSym === "^GSPC" ? "S&P 500" : "Nasdaq 100", candles: bench.candles } : undefined,
      notes,
    };
  }
  if (asset.feed === "frankfurter" && asset.feedId) {
    const candles = await fetchFxCandles(asset.feedId, opts.signal);
    return {
      asset, candles, mode: "live", rangeAvailable: false, source: "European Central Bank reference rates via Frankfurter", fetchedAt,
      notes: ["ECB publishes one reference rate per business day, so intraday highs, lows and volume are unavailable."],
    };
  }
  throw new Error(`No live feed covers ${asset.symbol}. Import a CSV or preview with simulated data.`);
}
