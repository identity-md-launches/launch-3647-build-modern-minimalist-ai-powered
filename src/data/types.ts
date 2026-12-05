export type AssetClass = "Crypto" | "Stock" | "ETF" | "Forex" | "Commodity" | "Index" | "Other";

export type Feed = "coinbase" | "frankfurter" | "none";

export interface Asset {
  symbol: string;
  name: string;
  assetClass: AssetClass;
  feed: Feed;
  /** Provider-specific id: Coinbase product id or "EUR/USD" for Frankfurter. */
  feedId?: string;
}

export interface Candle {
  /** Unix seconds, start of the daily bar (UTC). */
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  /** Volume in base units; null when the source has none (FX reference rates). */
  v: number | null;
}

export type DataMode = "live" | "csv" | "simulated";

export interface OrderBookSnapshot {
  bidDepth: number; // quote-currency value of bids within 1% of mid
  askDepth: number;
  spreadPct: number;
  mid: number;
  fetchedAt: number; // ms
}

export interface MarketData {
  asset: Asset;
  candles: Candle[]; // oldest first
  mode: DataMode;
  source: string; // human readable provider name
  fetchedAt: number; // ms epoch
  benchmark?: { symbol: string; candles: Candle[] };
  book?: OrderBookSnapshot;
  notes: string[];
}

export type Horizon = "short" | "medium" | "long";

export const HORIZONS: { id: Horizon; label: string; span: string; days: number }[] = [
  { id: "short", label: "Short term", span: "1 to 2 weeks", days: 10 },
  { id: "medium", label: "Medium term", span: "1 to 3 months", days: 60 },
  { id: "long", label: "Long term", span: "6 to 12 months", days: 250 },
];
