import { describe, expect, it } from "vitest";
import { sma, rsi, atr, fmtPrice } from "./indicators";
import { analyse } from "./orchestrator";
import { parseCsv, simulateCandles, summariseBook } from "../data/providers";
import { customAsset, pairParts, searchCatalog } from "../data/catalog";
import type { MarketData } from "../data/types";

const sim = (symbol = "TEST", feed: "none" | "frankfurter" = "none"): MarketData => ({
  asset: { symbol, name: "Test", assetClass: feed === "none" ? "Stock" : "Forex", feed },
  candles: simulateCandles(symbol, 320, Date.UTC(2026, 11, 1)),
  mode: "simulated", source: "Simulated series", fetchedAt: Date.UTC(2026, 11, 1), notes: [],
});

describe("indicators", () => {
  it("computes SMA and bounded RSI", () => {
    expect(sma([1, 2, 3, 4], 2).slice(1)).toEqual([1.5, 2.5, 3.5]);
    const r = rsi(simulateCandles("X").map((b) => b.c)).filter(Number.isFinite);
    expect(Math.min(...r)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...r)).toBeLessThanOrEqual(100);
    expect(atr(simulateCandles("X")).at(-1)).toBeGreaterThan(0);
    expect(fmtPrice(43123.456)).toBe("43,123.46");
  });
});

describe("orchestrator", () => {
  for (const h of ["short", "medium", "long"] as const) {
    it(`produces a full report for the ${h} horizon`, async () => {
      const seen: string[] = [];
      const r = await analyse(sim(), h, (a) => seen.push(a.id));
      expect(seen).toHaveLength(10);
      expect(r.agents).toHaveLength(10);
      expect(Math.abs(r.consensus.score)).toBeLessThanOrEqual(100);
      expect(["Bullish", "Neutral", "Bearish"]).toContain(r.consensus.stance);
      expect(r.scenarios.map((s) => s.name)).toEqual(["Bull case", "Base case", "Bear case"]);
      expect(r.scenarios[0].target).toBeGreaterThan(r.scenarios[2].target);
      expect(r.setups.length).toBeGreaterThanOrEqual(2);
      expect(r.summary.join(" ")).toMatch(/consensus score/);
      // fundamentals has no feed: it must abstain, not guess
      expect(r.agents.find((a) => a.id === "fundamentals")!.stance).toBe("No data");
      expect(r.challenges.some((c) => /simulated/i.test(c))).toBe(true);
    });
  }
  it("marks volume agents unavailable when the feed has no volume", async () => {
    const d = sim("EUR/USD", "frankfurter");
    d.mode = "live";
    d.candles = d.candles.map((b) => ({ ...b, v: null }));
    const r = await analyse(d, "medium");
    expect(r.agents.find((a) => a.id === "volume")!.stance).toBe("No data");
    expect(r.unavailable.join(" ")).toMatch(/volume/i);
  });
});

describe("data", () => {
  it("parses Yahoo-style CSV", () => {
    const rows = ["Date,Open,High,Low,Close,Adj Close,Volume"];
    for (let i = 0; i < 40; i++) rows.push(`2026-01-${String((i % 28) + 1).padStart(2, "0")},${100 + i},${102 + i},${99 + i},${101 + i},${101 + i},${1000 + i}`);
    const c = parseCsv(rows.join("\n"));
    expect(c).toHaveLength(40);
    expect(c[0].v).not.toBeNull();
  });
  it("rejects CSV without required columns", () => {
    expect(() => parseCsv("a,b\n1,2")).toThrow(/Date and Close/);
  });
  it("summarises an order book", () => {
    const s = summariseBook([[99.9, 10], [99, 5]], [[100.1, 2], [102, 50]]);
    expect(s.bidDepth).toBeGreaterThan(s.askDepth);
    expect(s.spreadPct).toBeCloseTo(0.2, 1);
  });
  it("searches the catalog and builds custom assets", () => {
    expect(searchCatalog("btc")[0].symbol).toBe("BTC");
    expect(searchCatalog("gold").map((a) => a.symbol)).toContain("XAU/USD");
    expect(customAsset("usdmxn")).toMatchObject({ symbol: "USD/MXN", feed: "frankfurter" });
    // Pairs are resolved against the Coinbase product catalog in the search box; offline they stay custom.
    expect(customAsset("PEPE-USD")).toMatchObject({ feed: "none" });
    expect(pairParts("PEPE-USD")).toEqual({ base: "PEPE", quote: "USD" });
    expect(customAsset("ASML")).toMatchObject({ feed: "yahoo", feedId: "ASML" });
    expect(customAsset("GC=F")).toMatchObject({ feed: "yahoo", tv: "COMEX:GC1!" });
  });
});
