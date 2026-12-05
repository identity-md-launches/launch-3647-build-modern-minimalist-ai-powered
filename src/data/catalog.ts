import type { Asset } from "./types";

const crypto = (symbol: string, name: string): Asset => ({
  symbol, name, assetClass: "Crypto", feed: "coinbase", feedId: `${symbol}-USD`, quote: "USD",
});
const fx = (pair: string, name: string): Asset => ({
  symbol: pair, name, assetClass: "Forex", feed: "frankfurter", feedId: pair,
});
const noFeed = (symbol: string, name: string, assetClass: Asset["assetClass"]): Asset => ({
  symbol, name, assetClass, feed: "none",
});

export const CATALOG: Asset[] = [
  crypto("BTC", "Bitcoin"),
  crypto("ETH", "Ethereum"),
  crypto("SOL", "Solana"),
  crypto("XRP", "XRP"),
  crypto("ADA", "Cardano"),
  crypto("DOGE", "Dogecoin"),
  crypto("AVAX", "Avalanche"),
  crypto("LINK", "Chainlink"),
  crypto("LTC", "Litecoin"),
  crypto("DOT", "Polkadot"),
  noFeed("AAPL", "Apple Inc.", "Stock"),
  noFeed("MSFT", "Microsoft Corp.", "Stock"),
  noFeed("NVDA", "NVIDIA Corp.", "Stock"),
  noFeed("TSLA", "Tesla Inc.", "Stock"),
  noFeed("AMZN", "Amazon.com Inc.", "Stock"),
  noFeed("GOOGL", "Alphabet Inc. Class A", "Stock"),
  noFeed("META", "Meta Platforms Inc.", "Stock"),
  noFeed("SPY", "SPDR S&P 500 ETF", "ETF"),
  noFeed("QQQ", "Invesco QQQ Trust", "ETF"),
  noFeed("IWM", "iShares Russell 2000 ETF", "ETF"),
  noFeed("GLD", "SPDR Gold Shares", "ETF"),
  noFeed("TLT", "iShares 20+ Year Treasury Bond ETF", "ETF"),
  fx("EUR/USD", "Euro / US dollar"),
  fx("GBP/USD", "British pound / US dollar"),
  fx("USD/JPY", "US dollar / Japanese yen"),
  fx("USD/CHF", "US dollar / Swiss franc"),
  fx("AUD/USD", "Australian dollar / US dollar"),
  fx("USD/CAD", "US dollar / Canadian dollar"),
  fx("EUR/GBP", "Euro / British pound"),
  noFeed("XAU/USD", "Gold spot", "Commodity"),
  noFeed("XAG/USD", "Silver spot", "Commodity"),
  noFeed("WTI", "WTI crude oil", "Commodity"),
  noFeed("BRENT", "Brent crude oil", "Commodity"),
  noFeed("NG", "Natural gas", "Commodity"),
  noFeed("HG", "Copper", "Commodity"),
  noFeed("SPX", "S&P 500 index", "Index"),
  noFeed("NDX", "Nasdaq 100 index", "Index"),
];

export function searchCatalog(query: string, limit = 8): Asset[] {
  const q = query.trim().toLowerCase();
  if (!q) return CATALOG.slice(0, limit);
  const scored = CATALOG.map((a) => {
    const s = a.symbol.toLowerCase();
    const n = a.name.toLowerCase();
    let score = -1;
    if (s === q) score = 100;
    else if (s.startsWith(q)) score = 80;
    else if (n.startsWith(q)) score = 60;
    else if (s.replace("/", "").includes(q.replace("/", ""))) score = 40;
    else if (n.includes(q)) score = 30;
    else if (a.assetClass.toLowerCase().startsWith(q)) score = 10;
    return { a, score };
  }).filter((x) => x.score >= 0);
  scored.sort((x, y) => y.score - x.score);
  return scored.slice(0, limit).map((x) => x.a);
}

/** Turn free text that matches nothing in the catalog into an asset. */
export function customAsset(query: string): Asset | null {
  const raw = query.trim().toUpperCase();
  if (!/^[A-Z0-9.^=/\-]{1,15}$/.test(raw)) return null;
  const fxMatch = /^([A-Z]{3})\/?([A-Z]{3})$/.exec(raw);
  const FX = ["USD", "EUR", "GBP", "JPY", "CHF", "AUD", "CAD", "NZD", "SEK", "NOK", "CNY", "HKD", "SGD", "MXN", "INR", "KRW", "ZAR", "PLN", "TRY", "BRL"];
  if (fxMatch && FX.includes(fxMatch[1]) && FX.includes(fxMatch[2]) && fxMatch[1] !== fxMatch[2]) {
    const pair = `${fxMatch[1]}/${fxMatch[2]}`;
    return { symbol: pair, name: `${fxMatch[1]} / ${fxMatch[2]} reference rate`, assetClass: "Forex", feed: "frankfurter", feedId: pair };
  }
  return { symbol: raw, name: "Custom instrument", assetClass: "Other", feed: "none" };
}

/**
 * Splits "BTC/EUR", "BTC-EUR" or "btc eur" into base and quote, or null.
 * Used to look the pair up in the Coinbase product catalog before falling back
 * to a custom instrument.
 */
export function pairParts(query: string): { base: string; quote: string } | null {
  const m = /^([A-Z0-9]{2,10})\s*[-/ ]\s*([A-Z0-9]{3,5})$/.exec(query.trim().toUpperCase());
  return m ? { base: m[1], quote: m[2] } : null;
}

/** Display name of a crypto base or quote code, when the catalog knows it. */
export function cryptoName(code: string): string {
  const FIAT: Record<string, string> = { USD: "US dollar", EUR: "Euro", GBP: "British pound", USDC: "USD Coin", USDT: "Tether" };
  return CATALOG.find((a) => a.assetClass === "Crypto" && a.symbol === code)?.name ?? FIAT[code] ?? code;
}
