import { describe, expect, it } from "vitest";
import { analyse } from "./orchestrator";
import { parseCsvDetailed, loadMarketData } from "../data/providers";
import { customAsset, pairParts } from "../data/catalog";
import { CALENDAR, eventsFor } from "../data/events";
import { reviewAgent, synthesise, type InferenceConfig } from "./inference";
import { buildContext, runAgent } from "./agents";
import type { Asset } from "../data/types";

const AAPL: Asset = { symbol: "AAPL", name: "Apple Inc.", assetClass: "Stock", feed: "none" };
const day = (i: number) => new Date(Date.UTC(2025, 0, 1) + i * 86400_000).toISOString().slice(0, 10);
const closeOnlyCsv = (f: (i: number) => number, n = 60) => ["Date,Close", ...Array.from({ length: n }, (_, i) => `${day(i)},${f(i)}`)].join("\n");

describe("long horizon with short history", () => {
  it("keeps every score and scenario finite and names the missing 120-session return", async () => {
    const data = await loadMarketData(AAPL, { mode: "csv", csvText: closeOnlyCsv((i) => 100 + i), csvName: "a.csv" });
    const r = await analyse(data, "long");
    expect(Number.isFinite(r.consensus.score)).toBe(true);
    expect(Number.isFinite(r.consensus.confidence)).toBe(true);
    r.scenarios.forEach((s) => { expect(Number.isFinite(s.target)).toBe(true); expect(Number.isFinite(s.changePct)).toBe(true); });
    r.path.forEach((p) => expect([p.bull, p.base, p.bear].every(Number.isFinite)).toBe(true));
    r.agents.forEach((a) => expect(Number.isFinite(a.score)).toBe(true));
    expect(r.summary.join(" ")).not.toMatch(/NaN|n\/a/);
    expect(r.unavailable.join(" ")).toMatch(/120-session return unavailable: needs 121 daily closes/);
  });
});

describe("close-only CSV", () => {
  it("records that open, high and low were absent and skips candle and close-location signals", async () => {
    expect(parseCsvDetailed(closeOnlyCsv(() => 100)).rangeAvailable).toBe(false);
    expect(parseCsvDetailed("Date,Open,High,Low,Close\n" + Array.from({ length: 40 }, (_, i) => `${day(i)},1,2,0.5,1.5`).join("\n")).rangeAvailable).toBe(true);
    const data = await loadMarketData(AAPL, { mode: "csv", csvText: closeOnlyCsv(() => 100), csvName: "flat.csv" });
    expect(data.rangeAvailable).toBe(false);
    const r = await analyse(data, "medium");
    const price = r.agents.find((a) => a.id === "price")!;
    const flow = r.agents.find((a) => a.id === "flow")!;
    expect(price.findings.join(" ")).not.toMatch(/doji|engulfing|hammer|shooting star/i);
    expect(flow.findings.join(" ")).not.toMatch(/pressure/i);
    expect(flow.confidence).toBe(0);
    expect(r.unavailable.join(" ")).toMatch(/Open, high and low were absent from the imported file/);
  });
});

describe("event calendar", () => {
  it("lists dated, sourced events inside the horizon in date order", () => {
    const from = Date.UTC(2026, 11, 5);
    const ev = eventsFor(AAPL, from, 92);
    expect(ev.length).toBeGreaterThan(3);
    ev.forEach((e) => { expect(e.source).toBeTruthy(); expect(e.url).toMatch(/^https:\/\/www\.(federalreserve|bls)\.gov\//); });
    const ts = ev.map((e) => Date.parse(e.at));
    expect([...ts].sort((a, b) => a - b)).toEqual(ts);
    expect(ts.every((t) => t >= from && t <= from + 92 * 86400_000)).toBe(true);
    expect(eventsFor({ symbol: "EUR/GBP", name: "", assetClass: "Forex", feed: "frankfurter" }, from, 92)).toEqual([]);
    expect(CALENDAR.every((e) => !Number.isNaN(Date.parse(e.at)))).toBe(true);
  });
});

describe("pair resolution", () => {
  it("splits slash, hyphen and space pair formats", () => {
    expect(pairParts("btc/eur")).toEqual({ base: "BTC", quote: "EUR" });
    expect(pairParts("ETH-BTC")).toEqual({ base: "ETH", quote: "BTC" });
    expect(pairParts("AAPL")).toBeNull();
    expect(customAsset("EUR/USD")?.feed).toBe("frankfurter");
  });
});

describe("model inference adapter", () => {
  const data = { asset: AAPL, candles: [] as never[], mode: "csv" as const, source: "t", fetchedAt: 0, notes: [] };
  it("uses each agent's own model and shows it in the result", async () => {
    const seen: string[] = [];
    const cfg: InferenceConfig = {
      url: "https://inference.invalid/v1/chat",
      models: { price: "model-a", orchestrator: "model-o" },
      fetchImpl: (async (_u: string, init: RequestInit) => {
        const body = JSON.parse(String(init.body)) as { model: string };
        seen.push(body.model);
        const content = body.model === "model-o"
          ? JSON.stringify({ summary: ["Synthesis one.", "Synthesis two."], challenges: ["Volume does not confirm."] })
          : JSON.stringify({ score: 42, confidence: 61, summary: "Model view.", findings: ["Finding."] });
        return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });
      }) as unknown as typeof fetch,
    };
    const md = await loadMarketData(AAPL, { mode: "simulated" });
    const ctx = buildContext(md, "medium");
    const out = await reviewAgent(cfg, runAgent("price", ctx), "blurb", "digest");
    expect(out.result.engine).toBe("model");
    expect(out.result.model).toBe("model-a");
    expect(out.result.score).toBe(42);
    const full = await analyse(md, "medium", undefined, 0, { inference: cfg });
    expect(full.engine.mode).toBe("model");
    expect(full.engine.orchestratorModel).toBe("model-o");
    expect(full.summary[0]).toBe("Synthesis one.");
    expect(seen).toContain("model-o");
    void data; void synthesise;
  });
  it("falls back to the quantitative result and says so when the model fails", async () => {
    const cfg: InferenceConfig = { url: "https://x.invalid", models: { price: "model-a" }, fetchImpl: (async () => new Response("", { status: 503 })) as unknown as typeof fetch };
    const md = await loadMarketData(AAPL, { mode: "simulated" });
    const out = await reviewAgent(cfg, runAgent("price", buildContext(md, "medium")), "b", "d");
    expect(out.failed).toBe(true);
    expect(out.result.engine).toBe("quant");
    expect(out.result.unavailable.join(" ")).toMatch(/model-a did not return a usable review/);
  });
  it("labels runs without inference as rule-based", async () => {
    const r = await analyse(await loadMarketData(AAPL, { mode: "simulated" }), "short");
    expect(r.engine.mode).toBe("quant");
    expect(r.agents.every((a) => a.engine === "quant")).toBe(true);
  });
});
