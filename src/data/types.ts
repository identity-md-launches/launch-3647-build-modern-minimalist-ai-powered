export type AssetClass = "Crypto" | "Stock" | "ETF" | "Forex" | "Commodity" | "Index" | "Other";

export type Feed = "coinbase" | "binance" | "frankfurter" | "yahoo" | "none";

export interface Asset {
  symbol: string;
  name: string;
  assetClass: AssetClass;
  feed: Feed;
  /** Provider-specific id: Coinbase product id, Binance symbol, Yahoo symbol or "EUR/USD" for Frankfurter. */
  feedId?: string;
  /** Quote currency of a crypto pair (Coinbase), for example "USD" or "EUR". */
  quote?: string;
  /** TradingView symbol for the embedded chart and technicals, for example "NASDAQ:AAPL". */
  tv?: string;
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
  /**
   * Whether open, high and low were observed. False for ECB reference rates and for
   * close-only CSV imports, whose open/high/low fields are filled with the close for
   * arithmetic only and must not be read as candles. Undefined means observed.
   */
  rangeAvailable?: boolean;
  notes: string[];
}

export type Horizon = "short" | "medium" | "long";

export const HORIZONS: { id: Horizon; label: string; span: string; days: number; calendarDays: number }[] = [
  { id: "short", label: "Short term", span: "1 to 2 weeks", days: 10, calendarDays: 14 },
  { id: "medium", label: "Medium term", span: "1 to 3 months", days: 60, calendarDays: 92 },
  { id: "long", label: "Long term", span: "6 to 12 months", days: 250, calendarDays: 366 },
];
