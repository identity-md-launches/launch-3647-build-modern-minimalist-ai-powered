import type { Asset } from "./types";
import { yahooAsset } from "./markets";

const crypto = (symbol: string, name: string): Asset => ({
  symbol, name, assetClass: "Crypto", feed: "coinbase", feedId: `${symbol}-USD`, quote: "USD", tv: `COINBASE:${symbol}USD`,
});
const bnCrypto = (symbol: string, name: string): Asset => ({
  symbol, name, assetClass: "Crypto", feed: "binance", feedId: `${symbol}USDT`, quote: "USDT", tv: `BINANCE:${symbol}USDT`,
});
const fx = (pair: string, name: string): Asset => ({
  symbol: pair, name, assetClass: "Forex", feed: "frankfurter", feedId: pair, tv: `FX_IDC:${pair.replace("/", "")}`,
});
/** Listed instruments loaded from Yahoo Finance daily bars. `y` is the Yahoo symbol when it differs from the display symbol. */
const listed = (symbol: string, name: string, assetClass: Asset["assetClass"], exchange: string, y = symbol): Asset => ({
  ...yahooAsset(y, name, assetClass, exchange), symbol,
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
  bnCrypto("BNB", "BNB"),
  bnCrypto("TRX", "TRON"),
  bnCrypto("TON", "Toncoin"),
  bnCrypto("SUI", "Sui"),
  bnCrypto("PEPE", "Pepe"),
  listed("AAPL", "Apple Inc.", "Stock", "NMS"),
  listed("MSFT", "Microsoft Corp.", "Stock", "NMS"),
  listed("NVDA", "NVIDIA Corp.", "Stock", "NMS"),
  listed("TSLA", "Tesla Inc.", "Stock", "NMS"),
  listed("AMZN", "Amazon.com Inc.", "Stock", "NMS"),
  listed("GOOGL", "Alphabet Inc. Class A", "Stock", "NMS"),
  listed("META", "Meta Platforms Inc.", "Stock", "NMS"),
  listed("JPM", "JPMorgan Chase & Co.", "Stock", "NYQ"),
  listed("BRK-B", "Berkshire Hathaway Class B", "Stock", "NYQ"),
  listed("ASML", "ASML Holding", "Stock", "NMS"),
  listed("MC.PA", "LVMH", "Stock", "PAR"),
  listed("7203.T", "Toyota Motor", "Stock", "JPX"),
  listed("SPY", "SPDR S&P 500 ETF", "ETF", "PCX"),
  listed("QQQ", "Invesco QQQ Trust", "ETF", "NMS"),
  listed("IWM", "iShares Russell 2000 ETF", "ETF", "PCX"),
  listed("GLD", "SPDR Gold Shares", "ETF", "PCX"),
  listed("TLT", "iShares 20+ Year Treasury Bond ETF", "ETF", "NMS"),
  fx("EUR/USD", "Euro / US dollar"),
  fx("GBP/USD", "British pound / US dollar"),
  fx("USD/JPY", "US dollar / Japanese yen"),
  fx("USD/CHF", "US dollar / Swiss franc"),
  fx("AUD/USD", "Australian dollar / US dollar"),
  fx("USD/CAD", "US dollar / Canadian dollar"),
  fx("EUR/GBP", "Euro / British pound"),
  listed("XAU/USD", "Gold (COMEX front-month futures)", "Commodity", "", "GC=F"),
  listed("XAG/USD", "Silver (COMEX front-month futures)", "Commodity", "", "SI=F"),
  listed("WTI", "WTI crude oil futures", "Commodity", "", "CL=F"),
  listed("BRENT", "Brent crude oil futures", "Commodity", "", "BZ=F"),
  listed("NG", "Natural gas futures", "Commodity", "", "NG=F"),
  listed("HG", "Copper futures", "Commodity", "", "HG=F"),
  listed("SPX", "S&P 500 index", "Index", "", "^GSPC"),
  listed("NDX", "Nasdaq 100 index", "Index", "", "^NDX"),
  listed("DJI", "Dow Jones Industrial Average", "Index", "", "^DJI"),
  listed("DAX", "DAX 40 index", "Index", "", "^GDAXI"),
  listed("N225", "Nikkei 225 index", "Index", "", "^N225"),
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
  // Anything else that looks like a listed ticker (ASML, 7203.T, GC=F, ^FTSE) is tried on Yahoo
  // Finance through the relay; pairs stay custom until an exchange confirms them.
  if (/^[A-Z0-9^][A-Z0-9.^=\-]{0,14}$/.test(raw) && !raw.includes("/") && !/^[A-Z0-9]+-[A-Z]{3,4}$/.test(raw)) {
    const a = yahooAsset(raw, "Listed instrument (Yahoo Finance)", "Other");
    if (a.feed !== "none") return a;
  }
  return { symbol: raw, name: "Custom instrument", assetClass: "Other", feed: "none", tv: raw.replace(/[/-]/g, "") };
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
