import type { Asset, Candle, MarketData, OrderBookSnapshot } from "./types";

const DAY = 86400;

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, { signal, headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`${new URL(url).host} answered ${res.status}`);
  return (await res.json()) as T;
}

/* ---------- Coinbase Exchange (public, keyless, CORS enabled) ---------- */

type CbCandle = [number, number, number, number, number, number]; // time, low, high, open, close, volume

export async function fetchCoinbaseCandles(productId: string, signal?: AbortSignal): Promise<Candle[]> {
  const rows = await getJson<CbCandle[]>(
    `https://api.exchange.coinbase.com/products/${encodeURIComponent(productId)}/candles?granularity=86400`,
    signal,
  );
  if (!Array.isArray(rows) || rows.length === 0) throw new Error(`No candles returned for ${productId}`);
  return rows
    .map(([t, l, h, o, c, v]) => ({ t, o, h, l, c, v }))
    .sort((a, b) => a.t - b.t);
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
  for (const line of lines.slice(1)) {
    const cells = line.split(sep).map((c) => c.trim().replace(/"/g, ""));
    const rawDate = cells[iDate];
    const asNum = Number(rawDate);
    const ms = Number.isFinite(asNum) && rawDate !== "" ? (asNum > 1e11 ? asNum : asNum * 1000) : Date.parse(rawDate);
    const c = Number(cells[iClose]);
    if (!Number.isFinite(ms) || !Number.isFinite(c) || c <= 0) continue;
    const num = (i: number) => (i >= 0 && Number.isFinite(Number(cells[i])) && cells[i] !== "" ? Number(cells[i]) : null);
    const o = num(iOpen) ?? c;
    const h = Math.max(num(iHigh) ?? Math.max(o, c), o, c);
    const l = Math.min(num(iLow) ?? Math.min(o, c), o, c);
    out.push({ t: Math.floor(ms / 1000), o, h, l, c, v: num(iVol) });
  }
  if (out.length < 30) throw new Error(`Only ${out.length} usable rows. At least 30 daily bars are needed.`);
  out.sort((a, b) => a.t - b.t);
  return out;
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
    const candles = parseCsv(opts.csvText ?? "");
    return { asset, candles, mode: "csv", source: `Your file ${opts.csvName ?? ""}`.trim(), fetchedAt, notes: ["Prices come from the file you imported and were not checked against an exchange."] };
  }
  if (opts.mode === "simulated") {
    return {
      asset, candles: simulateCandles(asset.symbol), mode: "simulated", source: "Simulated series", fetchedAt,
      notes: ["Simulated prices generated in your browser to preview the report. They are not market data for this asset."],
    };
  }
  if (asset.feed === "coinbase" && asset.feedId) {
    const benchId = asset.feedId === "BTC-USD" ? "ETH-USD" : "BTC-USD";
    const [candles, bench, book] = await Promise.all([
      fetchCoinbaseCandles(asset.feedId, opts.signal),
      fetchCoinbaseCandles(benchId, opts.signal).catch(() => null),
      fetchCoinbaseBook(asset.feedId, opts.signal).catch(() => null),
    ]);
    const notes = [] as string[];
    if (!bench) notes.push("Benchmark series could not be loaded, so relative strength is unavailable.");
    if (!book) notes.push("Order book snapshot could not be loaded, so order flow is unavailable.");
    return {
      asset, candles, mode: "live", source: "Coinbase Exchange daily candles", fetchedAt,
      benchmark: bench ? { symbol: benchId.replace("-USD", ""), candles: bench } : undefined,
      book: book ?? undefined, notes,
    };
  }
  if (asset.feed === "frankfurter" && asset.feedId) {
    const candles = await fetchFxCandles(asset.feedId, opts.signal);
    return {
      asset, candles, mode: "live", source: "European Central Bank reference rates via Frankfurter", fetchedAt,
      notes: ["ECB publishes one reference rate per business day, so intraday highs, lows and volume are unavailable."],
    };
  }
  throw new Error(`No keyless live feed covers ${asset.symbol}. Import a CSV or preview with simulated data.`);
}
