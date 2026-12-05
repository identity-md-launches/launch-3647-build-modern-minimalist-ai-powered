import type { Asset, AssetClass, Candle } from "./types";
import { MARKET_RELAY, relayEnabled } from "../config";

/**
 * Broad market coverage for the swarm.
 *
 * - Binance public market data (data-api.binance.vision, keyless, CORS enabled):
 *   daily candles and order book depth for every listed spot pair, which covers
 *   far more coins than Coinbase.
 * - Yahoo Finance daily bars and symbol search for stocks, ETFs, indices, futures
 *   and funds worldwide. Yahoo sends no CORS headers, so a static page reaches it
 *   through a relay: the operator's own (VITE_MARKET_DATA_URL, see
 *   proxy/market-relay.worker.js) or, by default, the public allorigins relay.
 * - CoinGecko search (keyless, CORS enabled) to recognise coins by name.
 */

const DAY = 86400;
export const BINANCE = "https://data-api.binance.vision/api/v3";

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, { signal, headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`${new URL(url).host} answered ${res.status}`);
  return (await res.json()) as T;
}

/** Wraps a Yahoo URL in the configured relay. `{url}` in the relay is replaced, otherwise the encoded URL is appended. */
export function relayed(url: string): string {
  const enc = encodeURIComponent(url);
  return MARKET_RELAY.includes("{url}") ? MARKET_RELAY.replace("{url}", enc) : `${MARKET_RELAY}${enc}`;
}

/** Relayed GET with one retry: public relays time out now and then (Cloudflare 522). */
async function relayJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  try {
    return await getJson<T>(relayed(url), signal);
  } catch (e) {
    if (signal?.aborted) throw e;
    await new Promise((r) => setTimeout(r, 600));
    return getJson<T>(relayed(url), signal).catch((err) => {
      throw new Error(`Yahoo Finance could not be reached through the market data relay (${err instanceof Error ? err.message : String(err)}). Try again in a moment.`);
    });
  }
}

/* ---------- Binance ---------- */

type BnKline = [number, string, string, string, string, string, ...unknown[]];

export async function fetchBinanceCandles(symbol: string, signal?: AbortSignal): Promise<Candle[]> {
  const rows = await getJson<BnKline[]>(`${BINANCE}/klines?symbol=${encodeURIComponent(symbol)}&interval=1d&limit=500`, signal);
  if (!Array.isArray(rows) || rows.length === 0) throw new Error(`No candles returned for ${symbol}`);
  return rows.map(([t, o, h, l, c, v]) => ({ t: Math.floor(t / 1000), o: +o, h: +h, l: +l, c: +c, v: +v }));
}

export async function fetchBinanceBook(symbol: string, signal?: AbortSignal): Promise<{ bids: [number, number][]; asks: [number, number][] }> {
  const b = await getJson<{ bids: [string, string][]; asks: [string, string][] }>(`${BINANCE}/depth?symbol=${encodeURIComponent(symbol)}&limit=500`, signal);
  return { bids: b.bids.map(([p, q]) => [+p, +q]), asks: b.asks.map(([p, q]) => [+p, +q]) };
}

const QUOTES = ["USDT", "USDC", "FDUSD", "BTC", "ETH", "EUR", "TRY", "BRL", "JPY", "BNB"];
let binanceSymbols: Promise<Set<string>> | null = null;

/** Every Binance spot symbol, loaded once per session (about 160 KB). */
export function binanceSymbolSet(signal?: AbortSignal): Promise<Set<string>> {
  if (!binanceSymbols) {
    binanceSymbols = getJson<{ symbol: string }[]>(`${BINANCE}/ticker/price`, signal)
      .then((rows) => new Set(rows.map((r) => r.symbol)))
      .catch((e) => { binanceSymbols = null; throw e; });
  }
  return binanceSymbols;
}

export function binanceAsset(base: string, quote: string, name?: string): Asset {
  return {
    symbol: `${base}/${quote}`, name: name ?? `${base} / ${quote}`, assetClass: "Crypto",
    feed: "binance", feedId: `${base}${quote}`, quote, tv: `BINANCE:${base}${quote}`,
  };
}

/** Finds Binance pairs for a coin ticker (PEPE, RENDER) or a typed pair (PEPE/USDT, SOL-EUR). */
export async function searchBinance(query: string, names: Record<string, string> = {}, signal?: AbortSignal): Promise<Asset[]> {
  const q = query.trim().toUpperCase().replace(/\s+/g, "");
  if (!/^[A-Z0-9]{2,12}([-/][A-Z0-9]{2,6})?$/.test(q)) return [];
  const set = await binanceSymbolSet(signal);
  const [base, quote] = q.split(/[-/]/);
  if (quote) return set.has(base + quote) ? [binanceAsset(base, quote, names[base])] : [];
  const out: Asset[] = [];
  for (const qt of QUOTES) if (set.has(base + qt)) { out.push(binanceAsset(base, qt, names[base] ? `${names[base]} / ${qt}` : undefined)); if (out.length >= 2) break; }
  return out;
}

/* ---------- CoinGecko (names to tickers) ---------- */

export async function searchCoinNames(query: string, signal?: AbortSignal): Promise<{ symbol: string; name: string }[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const r = await getJson<{ coins?: { symbol: string; name: string; market_cap_rank: number | null }[] }>(
    `https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(q)}`, signal);
  return (r.coins ?? []).filter((c) => c.market_cap_rank !== null).slice(0, 5).map((c) => ({ symbol: c.symbol.toUpperCase(), name: c.name }));
}

/* ---------- Yahoo Finance via relay ---------- */

interface YChart {
  chart: {
    result: {
      meta: { currency?: string; symbol: string; longName?: string; shortName?: string; instrumentType?: string; exchangeName?: string };
      timestamp?: number[];
      indicators: { quote: { open: (number | null)[]; high: (number | null)[]; low: (number | null)[]; close: (number | null)[]; volume: (number | null)[] }[] };
    }[] | null;
    error: { description?: string } | null;
  };
}

export async function fetchYahooCandles(symbol: string, signal?: AbortSignal): Promise<{ candles: Candle[]; currency?: string; hasVolume: boolean }> {
  if (!relayEnabled) throw new Error("No market data relay is configured for stocks, ETFs, indices and futures.");
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=2y&interval=1d&includePrePost=false`;
  const body = await relayJson<YChart>(url, signal);
  const res = body.chart?.result?.[0];
  if (!res || !res.timestamp) throw new Error(body.chart?.error?.description ?? `Yahoo Finance has no daily bars for ${symbol}`);
  const q = res.indicators.quote[0];
  const out: Candle[] = [];
  let vols = 0;
  res.timestamp.forEach((t, i) => {
    const c = q.close[i];
    if (c == null || !Number.isFinite(c) || c <= 0) return;
    const o = q.open[i] ?? c;
    const h = Math.max(q.high[i] ?? Math.max(o, c), o, c);
    const l = Math.min(q.low[i] ?? Math.min(o, c), o, c);
    const v = q.volume[i];
    if (v) vols++;
    out.push({ t: Math.floor(t / DAY) * DAY, o, h, l, c, v: v ?? null });
  });
  if (out.length < 2) throw new Error(`Yahoo Finance has no daily bars for ${symbol}`);
  // Index and FX series report zero volume; treat that as unavailable rather than as no trading.
  const hasVolume = vols > out.length * 0.8;
  return { candles: hasVolume ? out : out.map((b) => ({ ...b, v: null })), currency: res.meta.currency, hasVolume };
}

interface YSearch { quotes?: { symbol: string; shortname?: string; longname?: string; quoteType?: string; exchange?: string; exchDisp?: string }[] }

const CLASS: Record<string, AssetClass> = {
  EQUITY: "Stock", ETF: "ETF", MUTUALFUND: "ETF", INDEX: "Index", FUTURE: "Commodity", CURRENCY: "Forex", CRYPTOCURRENCY: "Crypto",
};

/** Yahoo exchange codes to TradingView prefixes, for the embedded chart. */
const TV_EXCHANGE: Record<string, string> = {
  NMS: "NASDAQ", NGM: "NASDAQ", NCM: "NASDAQ", NAS: "NASDAQ", NYQ: "NYSE", NYS: "NYSE", PCX: "AMEX", ASE: "AMEX", BTS: "CBOE",
  LSE: "LSE", PAR: "EURONEXT", AMS: "EURONEXT", BRU: "EURONEXT", GER: "XETR", FRA: "FWB", MIL: "MIL", MCE: "BME", EBS: "SIX",
  TOR: "TSX", VAN: "TSXV", ASX: "ASX", HKG: "HKEX", JPX: "TSE", TYO: "TSE", KSC: "KRX", NSI: "NSE", BSE: "BSE", SAO: "BMFBOVESPA", STO: "OMXSTO", CPH: "OMXCOP", HEL: "OMXHEX", OSL: "OSL",
};

const TV_INDEX: Record<string, string> = {
  "^GSPC": "SP:SPX", "^NDX": "NASDAQ:NDX", "^IXIC": "NASDAQ:IXIC", "^DJI": "DJ:DJI", "^RUT": "TVC:RUT", "^VIX": "CBOE:VIX",
  "^FTSE": "TVC:UKX", "^GDAXI": "XETR:DAX", "^FCHI": "EURONEXT:PX1", "^N225": "TVC:NI225", "^HSI": "TVC:HSI", "^STOXX50E": "TVC:SX5E",
};

/** Best-effort TradingView symbol for a Yahoo symbol. TradingView resolves bare tickers itself when no prefix is known. */
export function tvFromYahoo(symbol: string, exchange?: string): string {
  if (TV_INDEX[symbol]) return TV_INDEX[symbol];
  const fut = /^([A-Z]{1,3})=F$/.exec(symbol);
  if (fut) {
    const venue: Record<string, string> = { GC: "COMEX", SI: "COMEX", HG: "COMEX", CL: "NYMEX", NG: "NYMEX", BZ: "NYMEX", PL: "NYMEX", PA: "NYMEX", ES: "CME_MINI", NQ: "CME_MINI", ZC: "CBOT", ZW: "CBOT", ZS: "CBOT" };
    return `${venue[fut[1]] ?? "CME"}:${fut[1]}1!`;
  }
  const fx = /^([A-Z]{6})=X$/.exec(symbol);
  if (fx) return `FX_IDC:${fx[1]}`;
  const crypto = /^([A-Z0-9]+)-USD$/.exec(symbol);
  if (crypto) return `CRYPTO:${crypto[1]}USD`;
  const prefix = exchange ? TV_EXCHANGE[exchange] : undefined;
  const bare = symbol.replace(/\.[A-Z]{1,3}$/, "").replace("-", ".");
  return prefix ? `${prefix}:${bare}` : bare;
}

export function yahooAsset(symbol: string, name: string, assetClass: AssetClass, exchange?: string): Asset {
  return { symbol, name, assetClass, feed: relayEnabled ? "yahoo" : "none", feedId: symbol, tv: tvFromYahoo(symbol, exchange) };
}

/** Stocks, ETFs, indices, futures and funds on any exchange Yahoo Finance covers. */
export async function searchYahoo(query: string, signal?: AbortSignal): Promise<Asset[]> {
  const q = query.trim();
  if (!relayEnabled || q.length < 1) return [];
  const url = `https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=8&newsCount=0&listsCount=0`;
  const body = await getJson<YSearch>(relayed(url), signal);
  return (body.quotes ?? [])
    // Crypto and spot FX already have direct exchange feeds; keep Yahoo for everything else.
    .filter((x) => x.symbol && x.quoteType && CLASS[x.quoteType] && x.quoteType !== "CRYPTOCURRENCY" && x.quoteType !== "CURRENCY")
    .map((x) => yahooAsset(x.symbol, `${x.longname ?? x.shortname ?? x.symbol}${x.exchDisp ? ` · ${x.exchDisp}` : ""}`, CLASS[x.quoteType!], x.exchange));
}

/**
 * Remote search across every source. Each source fails on its own, so one
 * outage never empties the list.
 */
export async function searchMarkets(query: string, signal?: AbortSignal): Promise<Asset[]> {
  const coinNames = await searchCoinNames(query, signal).catch(() => [] as { symbol: string; name: string }[]);
  const names = Object.fromEntries(coinNames.map((c) => [c.symbol, c.name]));
  const tickers = [query.trim(), ...coinNames.map((c) => c.symbol)];
  const [yahoo, ...binance] = await Promise.all([
    searchYahoo(query, signal).catch(() => [] as Asset[]),
    ...[...new Set(tickers.map((t) => t.toUpperCase()))].slice(0, 4).map((t) => searchBinance(t, names, signal).catch(() => [] as Asset[])),
  ]);
  const seen = new Set<string>();
  return [...binance.flat(), ...yahoo].filter((a) => (seen.has(a.symbol) ? false : (seen.add(a.symbol), true))).slice(0, 10);
}

/* ---------- Watchlist quotes ---------- */

export interface Quote { last: number; changePct: number }

export async function binanceQuotes(symbols: string[], signal?: AbortSignal): Promise<Record<string, Quote>> {
  const rows = await getJson<{ symbol: string; lastPrice: string; priceChangePercent: string }[]>(
    `${BINANCE}/ticker/24hr?symbols=${encodeURIComponent(JSON.stringify(symbols))}`, signal);
  return Object.fromEntries(rows.map((r) => [r.symbol, { last: +r.lastPrice, changePct: +r.priceChangePercent }]));
}

export async function yahooQuotes(symbols: string[], signal?: AbortSignal): Promise<Record<string, Quote>> {
  if (!relayEnabled) return {};
  const pairs = await Promise.all(symbols.map(async (sym) => {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=5d&interval=1d`;
    const body = await getJson<YChart>(relayed(url), signal).catch(() => null);
    const res = body?.chart?.result?.[0];
    const closes = (res?.indicators.quote[0]?.close ?? []).filter((c): c is number => typeof c === "number");
    if (closes.length < 2) return null;
    const last = closes[closes.length - 1], prev = closes[closes.length - 2];
    return [sym, { last, changePct: ((last - prev) / prev) * 100 }] as const;
  }));
  return Object.fromEntries(pairs.filter((p): p is NonNullable<typeof p> => p !== null));
}
