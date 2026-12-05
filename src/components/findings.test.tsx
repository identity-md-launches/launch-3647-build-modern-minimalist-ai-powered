import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { layoutLevelLabels } from "./PriceChart";
import { analyse, engineBadge, engineSentence } from "../analysis/orchestrator";
import { loadMarketData } from "../data/providers";
import type { InferenceConfig } from "../analysis/inference";
import type { Asset } from "../data/types";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const day = (i: number) => new Date(Date.UTC(2025, 0, 1) + i * 86400_000).toISOString().slice(0, 10);
const csv = (n: number, f: (i: number) => number) => ["Date,Close", ...Array.from({ length: n }, (_, i) => `${day(i)},${f(i)}`)].join("\n");
const AAPL: Asset = { symbol: "AAPL", name: "Apple Inc.", assetClass: "Stock", feed: "none" };

/** 300 descending Coinbase daily candles ending today. */
function cbCandles() {
  const now = Math.floor(Date.now() / 86400_000) * 86400;
  return Array.from({ length: 300 }, (_, i) => {
    const c = 100 + Math.sin(i / 9) * 5 + i * 0.05;
    return [now - i * 86400, c - 1, c + 1, c - 0.3, c, 1000 + i];
  });
}

beforeEach(() => {
  vi.resetModules();
  Element.prototype.scrollIntoView = vi.fn();
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
  window.scrollTo = vi.fn() as never;
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
const loadApp = async () => (await import("../App")).default;

async function pickAsset(sym: string) {
  const input = screen.getByRole("combobox");
  await userEvent.clear(input);
  await userEvent.type(input, sym);
  await userEvent.click(await screen.findByRole("option", { name: new RegExp(`^${sym}`) }));
}

describe("finding b3f84a16: a confirmed payment survives a data correction", () => {
  it("refuses a short CSV before payment", async () => {
    vi.stubEnv("VITE_PAYMENT_LINK", "https://pay.example.test/link");
    vi.stubEnv("VITE_PAYMENT_VERIFY_URL", "https://verify.example.test/check");
    // With the Yahoo relay switched off, listed stocks fall back to CSV import.
    vi.stubEnv("VITE_MARKET_DATA_URL", "off");
    vi.stubGlobal("fetch", vi.fn(async () => json({}, 503)));
    const App = await loadApp();
    render(<App pace={0} />);
    await pickAsset("AAPL");
    await userEvent.click(screen.getByRole("button", { name: "Continue to payment" }));
    const file = new File([csv(59, (i) => 100 + i)], "short.csv", { type: "text/csv" });
    await userEvent.upload(screen.getByLabelText("CSV file"), file);
    expect(await screen.findByText(/has 59 daily bars; at least 60 are needed/)).toBeTruthy();
    expect(screen.getByText(/Pay \$4\.00/).closest("a")!.getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByText(/Pay \$4\.00/).closest("a")!.hasAttribute("href")).toBe(false);
    await userEvent.upload(screen.getByLabelText("CSV file"), new File([csv(60, (i) => 100 + i)], "ok.csv", { type: "text/csv" }));
    await screen.findByText("Loaded ok.csv");
    expect(screen.getByRole("link", { name: /Pay \$4\.00/ }).getAttribute("aria-disabled")).toBe("false");
  });

  it("lets Back reopen data setup and resume the same paid order", async () => {
    vi.stubEnv("VITE_PAYMENT_LINK", "https://pay.example.test/link");
    vi.stubEnv("VITE_PAYMENT_VERIFY_URL", "https://verify.example.test/check");
    const queried: string[] = [];
    let feedUp = false;
    let firstOrder = "";
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url.startsWith("https://verify.example.test/check")) {
        const order = new URL(url).searchParams.get("order")!;
        queried.push(order);
        firstOrder ||= order;
        return json({ order, paid: order === firstOrder });
      }
      if (!feedUp) return json({ message: "down" }, 503);
      if (url.includes("/candles")) return json(url.includes("start=") ? [] : cbCandles());
      if (url.includes("/book")) return json({ bids: [["99", "2", 1]], asks: [["101", "2", 1]] });
      return json({}, 404);
    }));
    const App = await loadApp();
    render(<App pace={0} />);
    await userEvent.click(screen.getByRole("button", { name: "Continue to payment" }));
    const href = screen.getByRole("link", { name: /Pay \$4\.00/ }).getAttribute("href")!;
    fireEvent.click(screen.getByRole("link", { name: /Pay \$4\.00/ }));
    await userEvent.click(screen.getByRole("button", { name: "Check payment" }));
    await userEvent.click(await screen.findByRole("button", { name: "Back" }));
    // Data setup reopens with the confirmed order and no second payment.
    expect(screen.getByText(/Payment confirmed/)).toBeTruthy();
    expect(screen.queryByRole("link", { name: /Pay \$4\.00/ })).toBeNull();
    expect(href).toContain(encodeURIComponent(firstOrder));
    // Leaving for the composer keeps the entitlement too.
    await userEvent.click(screen.getByRole("button", { name: "Change asset or horizon" }));
    await userEvent.click(screen.getByRole("button", { name: "Resume paid analysis" }));
    feedUp = true;
    await userEvent.click(screen.getByRole("button", { name: "Resume paid analysis" }));
    await screen.findByRole("button", { name: "Download PDF report" }, { timeout: 4000 });
    expect(new Set(queried)).toEqual(new Set([firstOrder]));
    // Delivery consumes the order: the next report needs a new checkout.
    await userEvent.click(screen.getByRole("link", { name: "New analysis" }));
    expect(screen.queryByText(/Paid report waiting/)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Continue to payment" }));
    expect(screen.getByRole("link", { name: /Pay \$4\.00/ }).getAttribute("href")).not.toContain(encodeURIComponent(firstOrder));
  });
});

describe("finding 305174f0: live progress follows each agent by id", () => {
  it("shows running specialists, the abstaining agent in its own row and cross-checking before synthesis returns", async () => {
    vi.stubEnv("VITE_AGENT_INFERENCE_URL", "https://inference.example.test/v1/chat");
    const { AGENT_MODELS } = await import("../config");
    const delay: Record<string, number> = { [AGENT_MODELS.price]: 400, [AGENT_MODELS.volume]: 350, [AGENT_MODELS.orchestrator]: 500 };
    let orchestratorAsked = false;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (url.startsWith("https://inference.example.test")) {
        const body = JSON.parse(String(init!.body)) as { model: string };
        if (body.model === AGENT_MODELS.orchestrator) orchestratorAsked = true;
        await sleep(delay[body.model] ?? 30);
        const content = body.model === AGENT_MODELS.orchestrator
          ? JSON.stringify({ summary: ["Synthesis."], challenges: [] })
          : JSON.stringify({ score: 20, confidence: 50, summary: "View.", findings: [] });
        return json({ choices: [{ message: { content } }] });
      }
      return json({ message: "down" }, 503);
    }));
    const App = await loadApp();
    render(<App pace={0} />);
    await userEvent.click(screen.getByRole("button", { name: "Continue to free preview" }));
    await userEvent.click(screen.getByRole("button", { name: "Run free preview" }));
    await userEvent.click(await screen.findByRole("button", { name: "Preview with simulated prices" }));
    const row = (name: string) => within(screen.getByText(name, { selector: "li > span > span:not(.run-model), li > span" }).closest("li")!);
    await act(() => sleep(150));
    expect(row("Fundamentals, news and catalysts").getByText("No data")).toBeTruthy();
    expect(row("Price action").getByText("Running")).toBeTruthy();
    expect(row("Volume and participation").getByText("Running")).toBeTruthy();
    expect(row("Technical indicators").getByText("Bullish")).toBeTruthy();
    await act(() => sleep(400));
    expect(orchestratorAsked).toBe(true);
    expect(row("Orchestrator").getByText("Cross-checking")).toBeTruthy();
    expect(row("Price action").getByText("Bullish")).toBeTruthy();
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).not.toBe("100");
    await screen.findByRole("button", { name: "Download PDF report" }, { timeout: 4000 });
  });
});

describe("finding 4606a464: a pending Coinbase lookup never routes to CSV", () => {
  it("guards Enter and Continue until Coinbase answers", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url.endsWith("/products/BTC-EUR")) {
        await sleep(500);
        return json({ id: "BTC-EUR", base_currency: "BTC", quote_currency: "EUR", status: "online", trading_disabled: false });
      }
      return json({ message: "NotFound" }, 404);
    }));
    const App = await loadApp();
    render(<App pace={0} />);
    const input = screen.getByRole("combobox");
    await userEvent.clear(input);
    await userEvent.type(input, "BTC/EUR{Enter}");
    expect(screen.queryByText(/Other · CSV or demo/)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Continue to free preview" }));
    expect(screen.queryByText(/No keyless live feed/)).toBeNull();
    expect(screen.getAllByText(/Checking Coinbase for this pair/).length).toBeGreaterThan(0);
    await act(() => sleep(200)); // let the field's blur timer from the Continue click settle
    await userEvent.click(input);
    const opt = await screen.findByRole("option", { name: /Bitcoin \/ Euro/ }, { timeout: 2000 });
    expect(opt.textContent).toMatch(/Crypto · Live data/);
    expect(screen.queryByText(/Checking Coinbase for this pair/)).toBeNull();
  });

  it("offers a retry and an explicit CSV route when the lookup fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ message: "down" }, 503)));
    const App = await loadApp();
    render(<App pace={0} />);
    const input = screen.getByRole("combobox");
    await userEvent.clear(input);
    await userEvent.type(input, "BTC/EUR");
    await screen.findByRole("button", { name: "Check Coinbase again" }, { timeout: 2000 });
    await userEvent.click(screen.getByRole("button", { name: "use your own CSV prices" }));
    await userEvent.click(screen.getByRole("button", { name: "Continue to free preview" }));
    expect(screen.getByText(/No keyless live feed covers BTC\/EUR/)).toBeTruthy();
  });
});

describe("finding d01fa296: key-level labels never overlap", () => {
  const y = (p: number) => 300 - p;
  it("merges levels at the same formatted price into one label", () => {
    const out = layoutLevelLabels([
      { v: 100, c: "r", label: "Resistance", below: false },
      { v: 100, c: "g", label: "Support", below: false },
      { v: 90, c: "y", label: "Invalidation", below: true },
    ], y);
    expect(out.map((l) => l.text)).toEqual(["Resistance / support 100.00", "Invalidation 90.00"]);
  });
  it("staggers distinct labels whose text would intersect", () => {
    const out = layoutLevelLabels([
      { v: 100.5, c: "r", label: "Resistance", below: false },
      { v: 100, c: "g", label: "Support", below: false },
      { v: 99, c: "y", label: "Invalidation", below: true },
    ], y);
    expect(out).toHaveLength(3);
    for (let i = 1; i < out.length; i++) expect(out[i].y - out[i - 1].y).toBeGreaterThanOrEqual(15);
  });
});

describe("finding 66eb1660: short imports are not reported as a year", () => {
  it("labels the closes and returns actually used and states full-year history is missing", async () => {
    const md = await loadMarketData(AAPL, { mode: "csv", csvText: csv(60, (i) => 100 + i), csvName: "t.csv" });
    const r = await analyse(md, "long");
    const sent = r.agents.find((a) => a.id === "sentiment")!;
    const ctx = r.agents.find((a) => a.id === "context")!;
    expect(sent.findings.join(" ")).toContain("range across 60 imported closes (100.00 to 159.00)");
    expect(sent.findings.join(" ")).not.toContain("52-week");
    expect(sent.unavailable.join(" ")).toContain("Full-year history unavailable");
    expect(ctx.findings.join(" ")).toContain("across all 59 available daily returns (59 days)");
    expect(ctx.findings.join(" ")).not.toContain("over the year");
    expect(ctx.unavailable.join(" ")).toContain("Full-year history unavailable");
  });
  it("keeps the 52-week label when the data covers a year", async () => {
    const md = await loadMarketData(AAPL, { mode: "csv", csvText: csv(400, (i) => 100 + Math.sin(i / 7) * 5), csvName: "t.csv" });
    const r = await analyse(md, "long");
    expect(r.agents.find((a) => a.id === "sentiment")!.findings.join(" ")).toContain("52-week range");
    expect(r.agents.find((a) => a.id === "context")!.findings.join(" ")).toContain("over the past year");
  });
});

describe("finding afbba08a: engine provenance covers the synthesis", () => {
  it("labels an AI synthesis over rule-based specialist scores and names its model", async () => {
    const cfg: InferenceConfig = {
      url: "https://inference.invalid/v1/chat",
      models: { price: "m-a", volume: "m-b", technical: "m-c", orchestrator: "m-o" },
      fetchImpl: (async (_u: string, init: RequestInit) => {
        const body = JSON.parse(String(init.body)) as { model: string };
        const content = body.model === "m-o"
          ? JSON.stringify({ summary: ["This is text supplied by the orchestration model."], challenges: [] })
          : JSON.stringify({ error: "malformed specialist output" });
        return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });
      }) as unknown as typeof fetch,
    };
    const md = await loadMarketData(AAPL, { mode: "simulated" });
    const r = await analyse(md, "medium", undefined, 0, { inference: cfg });
    expect(r.engine.mode).toBe("synthesis");
    expect(engineBadge(r.engine, "Quantitative research preview")).toBe("AI synthesis with rule-based specialist scores");
    expect(engineSentence(r.engine)).toContain("m-o");
    expect(engineSentence(r.engine)).not.toContain("no AI model was called");
    expect(r.agents.find((a) => a.id === "price")!.fallbackFrom).toBe("m-a");
  });
  it("describes all-failed calls as fallbacks", () => {
    const e = { mode: "quant" as const, modelCalls: 4, modelFailures: 4 };
    expect(engineBadge(e, "Quantitative research preview")).toBe("Rule-based fallback");
    expect(engineSentence(e)).toMatch(/4 model calls were attempted and all failed/);
  });
});
