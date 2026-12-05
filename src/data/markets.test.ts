import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchYahooCandles, relayed, searchBinance, searchMarkets, tvFromYahoo } from "./markets";
import { loadMarketData } from "./providers";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
afterEach(() => vi.unstubAllGlobals());

const day = 86400;
const yahooChart = (n: number, volume = true) => ({
  chart: {
    error: null,
    result: [{
      meta: { symbol: "MC.PA", currency: "EUR" },
      timestamp: Array.from({ length: n }, (_, i) => 1_700_000_000 + i * day),
      indicators: { quote: [{
        open: Array.from({ length: n }, (_, i) => 100 + i),
        high: Array.from({ length: n }, (_, i) => 102 + i),
        low: Array.from({ length: n }, (_, i) => 99 + i),
        close: Array.from({ length: n }, (_, i) => (i === 3 ? null : 101 + i)),
        volume: Array.from({ length: n }, () => (volume ? 5000 : 0)),
      }] },
    }],
  },
});

describe("market coverage", () => {
  it("maps Yahoo symbols to TradingView symbols", () => {
    expect(tvFromYahoo("AAPL", "NMS")).toBe("NASDAQ:AAPL");
    expect(tvFromYahoo("MC.PA", "PAR")).toBe("EURONEXT:MC");
    expect(tvFromYahoo("BRK-B", "NYQ")).toBe("NYSE:BRK.B");
    expect(tvFromYahoo("CL=F")).toBe("NYMEX:CL1!");
    expect(tvFromYahoo("^GSPC")).toBe("SP:SPX");
  });

  it("routes Yahoo requests through the relay", () => {
    expect(relayed("https://query1.finance.yahoo.com/v8/finance/chart/AAPL")).toBe(
      "https://api.allorigins.win/raw?url=https%3A%2F%2Fquery1.finance.yahoo.com%2Fv8%2Ffinance%2Fchart%2FAAPL");
  });

  it("parses Yahoo daily bars, skips null closes and drops zero volume", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json(yahooChart(10, false))));
    const r = await fetchYahooCandles("MC.PA");
    expect(r.candles).toHaveLength(9);
    expect(r.currency).toBe("EUR");
    expect(r.hasVolume).toBe(false);
    expect(r.candles.every((c) => c.v === null)).toBe(true);
  });

  it("finds coins on Binance by ticker and by CoinGecko name", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url.includes("ticker/price")) return json([{ symbol: "PEPEUSDT" }, { symbol: "RENDERUSDT" }, { symbol: "RENDERFDUSD" }]);
      if (url.includes("coingecko")) return json({ coins: [{ symbol: "render", name: "Render", market_cap_rank: 60 }] });
      return json({ quotes: [] });
    }));
    expect((await searchBinance("pepe"))[0]).toMatchObject({ symbol: "PEPE/USDT", feed: "binance", feedId: "PEPEUSDT", tv: "BINANCE:PEPEUSDT" });
    const found = await searchMarkets("render network");
    expect(found.map((a) => a.symbol)).toContain("RENDER/USDT");
  });

  it("loads a stock with its S&P 500 benchmark and labels the relay", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json(yahooChart(300))));
    const md = await loadMarketData({ symbol: "MC.PA", name: "LVMH", assetClass: "Stock", feed: "yahoo", feedId: "MC.PA" }, { mode: "live" });
    expect(md.mode).toBe("live");
    expect(md.candles.length).toBe(299);
    expect(md.benchmark?.symbol).toBe("S&P 500");
    expect(md.source).toMatch(/Yahoo Finance daily bars \(MC\.PA, EUR\)/);
    expect(md.notes.join(" ")).toMatch(/public relay/);
  });

  it("loads a Binance pair with candles, benchmark and order book", async () => {
    const kl = Array.from({ length: 300 }, (_, i) => [(1_700_000_000 + i * day) * 1000, "1", "1.2", "0.9", "1.1", "1000"]);
    vi.stubGlobal("fetch", vi.fn(async (url: string) =>
      url.includes("depth") ? json({ bids: [["1.09", "100"]], asks: [["1.11", "80"]] }) : json(kl)));
    const md = await loadMarketData({ symbol: "PEPE/USDT", name: "Pepe", assetClass: "Crypto", feed: "binance", feedId: "PEPEUSDT", quote: "USDT" }, { mode: "live" });
    expect(md.candles).toHaveLength(300);
    expect(md.benchmark?.symbol).toBe("BTC/USDT");
    expect(md.book?.spreadPct).toBeGreaterThan(0);
  });
});
