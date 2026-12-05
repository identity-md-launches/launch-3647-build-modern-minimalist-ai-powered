import type { Horizon, MarketData } from "../data/types";
import { HORIZONS } from "../data/types";
import { CALENDAR_COVERS_UNTIL, CALENDAR_RETRIEVED, eventsFor, usMacroApplies } from "../data/events";
import { AGENTS, buildContext, runAgent, stanceOf, type AgentResult, type Context, type Stance } from "./agents";
import { dataDigest, reviewAgent, synthesise, type InferenceConfig } from "./inference";
import { clamp, fmtPrice, last, logReturns, mean, sma, stdev, slopePct, bollinger } from "./indicators";

const WEIGHTS: Record<Horizon, Record<string, number>> = {
  short: { price: 1.4, volume: 1.2, technical: 1.2, patterns: 1, mtf: 0.8, context: 0.7, fundamentals: 0.6, sentiment: 0.8, flow: 1.3, risk: 0.8 },
  medium: { price: 1, volume: 1, technical: 1.1, patterns: 1.1, mtf: 1.2, context: 1, fundamentals: 1, sentiment: 0.8, flow: 0.8, risk: 0.8 },
  long: { price: 0.7, volume: 0.9, technical: 0.9, patterns: 0.9, mtf: 1.4, context: 1.2, fundamentals: 1.5, sentiment: 0.6, flow: 0.4, risk: 0.8 },
};

export interface ScenarioPoint { t: number; bull: number; base: number; bear: number }
export interface Scenario { name: "Bull case" | "Base case" | "Bear case"; target: number; changePct: number; trigger: string; invalidation: string }
export interface Setup { name: string; direction: "Long" | "Short" | "Wait"; entry: [number, number]; stop: number; targets: number[]; rr: number; risks: string[]; note: string }
export interface Catalyst {
  title: string;
  detail: string;
  kind: "Price level" | "Indicator" | "Scheduled event" | "Event to watch";
  /** Unix ms of a dated, sourced calendar event. */
  at?: number;
  source?: string;
  url?: string;
}

/**
 * How the report was produced. "model": at least one specialist was reviewed by its AI
 * model. "synthesis": every specialist score is rule-based but the orchestrator model
 * wrote the synthesis. "quant": no model output is used (none called, or all failed).
 */
export interface Engine {
  mode: "quant" | "model" | "synthesis";
  orchestratorModel?: string;
  modelCalls: number;
  modelFailures: number;
}

export interface Report {
  id: string;
  createdAt: number;
  horizon: Horizon;
  data: MarketData;
  price: number;
  change1d: number;
  lastBarTime: number;
  agents: AgentResult[];
  consensus: { score: number; stance: Stance; confidence: number; agreement: number; coverage: number };
  agreements: string[];
  disagreements: string[];
  challenges: string[];
  path: ScenarioPoint[];
  scenarios: Scenario[];
  levels: { supports: number[]; resistances: number[]; support: number; resistance: number; invalidation: number };
  setups: Setup[];
  catalysts: Catalyst[];
  summary: string[];
  unavailable: string[];
  engine: Engine;
}

export function consolidate(ctx: Context, agents: AgentResult[]): Report {
  const { data, horizon, price } = ctx;
  const w = WEIGHTS[horizon];
  // Only finite scores with data enter the consensus.
  const active = agents.filter((a) => a.confidence > 0 && Number.isFinite(a.score) && Number.isFinite(a.confidence));
  const totalW = active.reduce((s, a) => s + w[a.id] * a.confidence, 0) || 1;
  const score = Math.round(active.reduce((s, a) => s + a.score * w[a.id] * a.confidence, 0) / totalW);
  const stance = stanceOf(score, active.length ? 1 : 0);
  const sameSide = active.filter((a) => a.stance === stance).length;
  const agreement = active.length ? sameSide / active.length : 0;
  const coverage = active.length / agents.length;
  const confidence = Math.round(clamp(mean(active.map((a) => a.confidence)) * (0.55 + 0.45 * agreement) * (0.6 + 0.4 * coverage), 0, 100));

  const bulls = active.filter((a) => a.stance === "Bullish");
  const bears = active.filter((a) => a.stance === "Bearish");
  const agreements: string[] = [];
  const disagreements: string[] = [];
  if (bulls.length) agreements.push(`Bullish: ${bulls.map((a) => `${a.name} (${a.score > 0 ? "+" : ""}${a.score})`).join(", ")}.`);
  if (bears.length) agreements.push(`Bearish: ${bears.map((a) => `${a.name} (${a.score})`).join(", ")}.`);
  const neutrals = active.filter((a) => a.stance === "Neutral");
  if (neutrals.length) agreements.push(`Neutral: ${neutrals.map((a) => a.name).join(", ")}.`);
  if (bulls.length && bears.length) {
    const b = [...bulls].sort((x, y) => y.score * y.confidence - x.score * x.confidence)[0];
    const s = [...bears].sort((x, y) => x.score * x.confidence - y.score * y.confidence)[0];
    disagreements.push(`${b.name} reads ${b.score > 0 ? "+" : ""}${b.score} while ${s.name} reads ${s.score}. ${b.summary} Against that: ${s.summary}`);
  }
  const spread = stdev(active.map((a) => a.score));
  if (spread > 35) disagreements.push(`Agent scores are widely spread (standard deviation ${spread.toFixed(0)} points), so the consensus is fragile.`);
  if (!disagreements.length) disagreements.push("No agent takes the opposite side of the consensus with meaningful confidence.");

  const get = (id: string) => agents.find((a) => a.id === id)!;
  const challenges: string[] = [];
  const ageDays = (Date.now() / 1000 - last(data.candles).t) / 86400;
  if (data.mode === "live" && ageDays > 4) challenges.push(`The latest bar is ${ageDays.toFixed(0)} days old. Treat the read as stale.`);
  if (data.mode === "simulated") challenges.push("This run uses simulated prices. The verdict demonstrates the method only and says nothing about the real asset.");
  if (get("technical").stance === "Bullish" && get("volume").stance === "Bearish") challenges.push("Indicators are bullish but volume is not confirming. Rallies on fading participation often fail.");
  if (get("technical").stance === "Bearish" && get("volume").stance === "Bullish") challenges.push("Indicators are bearish while volume shows accumulation. Selling may be exhausting.");
  if (get("price").stance !== get("mtf").stance && get("price").stance !== "No data" && get("mtf").stance !== "No data")
    challenges.push(`Near-term price action (${get("price").stance.toLowerCase()}) disagrees with the multi-timeframe trend (${get("mtf").stance.toLowerCase()}). Expect chop until one gives way.`);
  if (get("fundamentals").confidence === 0) challenges.push("Fundamentals and news were not assessed. A scheduled event can override every technical signal here.");
  if (stance === "Bullish" && get("risk").score < 0) challenges.push("The bias is bullish but reward to risk from the current price is below 1. Waiting for a pullback toward support improves the trade.");
  if (stance === "Bearish" && get("risk").score > 20) challenges.push("The bias is bearish but price is near support with room to resistance. Shorting into support carries poor reward to risk.");
  if (coverage < 0.8) challenges.push(`Only ${active.length} of ${agents.length} agents had data. Confidence is reduced accordingly.`);

  // Scenario envelopes: random walk with today's volatility, drift from a dampened trend.
  const days = HORIZONS.find((h) => h.id === horizon)!.days;
  const r = logReturns(ctx.closes);
  const sigma = stdev(r.slice(-60));
  const trend = slopePct(ctx.closes.slice(-Math.min(60, ctx.closes.length)));
  // Half the recent trend, nudged by the consensus, capped at 5% of a daily standard deviation per day.
  const mu = clamp(trend * 0.5 + (score / 100) * sigma * 0.02, -sigma * 0.05, sigma * 0.05);
  const step = horizon === "short" ? 1 : horizon === "medium" ? 2 : 7;
  const t0 = last(data.candles).t;
  const path: ScenarioPoint[] = [];
  for (let d = 0; d <= days; d += step) {
    const base = price * Math.exp(mu * d);
    const band = sigma * Math.sqrt(d);
    path.push({ t: t0 + d * 86400, base, bull: base * Math.exp(band), bear: base * Math.exp(-band) });
  }
  if (last(path).t !== t0 + days * 86400) {
    const base = price * Math.exp(mu * days);
    const band = sigma * Math.sqrt(days);
    path.push({ t: t0 + days * 86400, base, bull: base * Math.exp(band), bear: base * Math.exp(-band) });
  }
  const end = last(path);
  const { support, resistance, supports, resistances } = ctx.levels;
  const inval = support.price - 0.5 * ctx.atr;
  const pct = (p: number) => (p / price - 1) * 100;
  const scenarios: Scenario[] = [
    { name: "Bull case", target: end.bull, changePct: pct(end.bull), trigger: `Daily close above resistance at ${fmtPrice(resistance.price)}.`, invalidation: `Falls back below ${fmtPrice(price - ctx.atr)} after the breakout.` },
    { name: "Base case", target: end.base, changePct: pct(end.base), trigger: `Current ${trend >= 0 ? "upward" : "downward"} drift continues at half its 60-day pace.`, invalidation: `Close outside ${fmtPrice(support.price)} to ${fmtPrice(resistance.price)} changes the path.` },
    { name: "Bear case", target: end.bear, changePct: pct(end.bear), trigger: `Daily close below support at ${fmtPrice(support.price)}.`, invalidation: `Reclaims ${fmtPrice(resistance.price)} on a closing basis.` },
  ];

  // Setups
  const setups: Setup[] = [];
  const rr = (entry: number, stop: number, target: number) => Math.abs(target - entry) / Math.abs(entry - stop || 1e-12);
  const longEntry: [number, number] = [Math.max(support.price, price - 0.75 * ctx.atr), price];
  const longMid = (longEntry[0] + longEntry[1]) / 2;
  const longStop = Math.min(inval, longEntry[0] - ctx.atr);
  const longTargets = [resistance.price, Math.max(end.bull, resistance.price * 1.01)];
  const shortEntry: [number, number] = [price, Math.min(resistance.price, price + 0.75 * ctx.atr)];
  const shortMid = (shortEntry[0] + shortEntry[1]) / 2;
  const shortStop = Math.max(resistance.price + 0.5 * ctx.atr, shortEntry[1] + ctx.atr);
  const shortTargets = [support.price, Math.min(end.bear, support.price * 0.99)];
  const longSetup: Setup = {
    name: stance === "Bearish" ? "Counter-trend bounce long" : "Trend continuation long", direction: "Long", entry: longEntry, stop: longStop, targets: longTargets,
    rr: rr(longMid, longStop, longTargets[0]),
    risks: ["Stop sits below the nearest support cluster; a sweep of that level can trigger it before a reversal.", stance === "Bearish" ? "Trades against the consensus bias." : "Upside is capped first at resistance."],
    note: `Buy in the zone, exit on a daily close below ${fmtPrice(longStop)}.`,
  };
  const shortSetup: Setup = {
    name: stance === "Bullish" ? "Counter-trend fade short" : "Breakdown short", direction: "Short", entry: shortEntry, stop: shortStop, targets: shortTargets,
    rr: rr(shortMid, shortStop, shortTargets[0]),
    risks: ["Short positions face unlimited upside risk and funding or borrow costs.", stance === "Bullish" ? "Trades against the consensus bias." : "Support may hold and squeeze shorts."],
    note: `Sell in the zone, exit on a daily close above ${fmtPrice(shortStop)}.`,
  };
  if (stance === "Bearish") setups.push(shortSetup, longSetup); else setups.push(longSetup, shortSetup);
  if (stance === "Neutral" || confidence < 40) {
    setups.unshift({
      name: "Wait for confirmation", direction: "Wait", entry: [support.price, resistance.price], stop: inval, targets: [resistance.price],
      rr: rr(support.price, inval, resistance.price),
      risks: ["Waiting can miss the first part of a move."],
      note: `Stand aside until price closes outside ${fmtPrice(support.price)} to ${fmtPrice(resistance.price)}.`,
    });
  }

  // Catalysts
  const catalysts: Catalyst[] = [
    { kind: "Price level", title: `Resistance test at ${fmtPrice(resistance.price)}`, detail: `${pct(resistance.price).toFixed(1)}% above. A daily close above it triggers the bull case.` },
    { kind: "Price level", title: `Support test at ${fmtPrice(support.price)}`, detail: `${Math.abs(pct(support.price)).toFixed(1)}% below. A daily close below it triggers the bear case.` },
  ];
  const s50 = last(sma(ctx.closes, 50));
  const s200 = last(sma(ctx.closes, 200));
  if (Number.isFinite(s200)) {
    const gap = (s50 / s200 - 1) * 100;
    if (Math.abs(gap) < 3) catalysts.push({ kind: "Indicator", title: `${gap >= 0 ? "Death" : "Golden"} cross watch`, detail: `The 50-day average is ${Math.abs(gap).toFixed(1)}% ${gap >= 0 ? "above" : "below"} the 200-day. A cross would shift the long-term trend read.` });
  }
  const bb = bollinger(ctx.closes);
  const widths = bb.upper.map((u, i) => (u - bb.lower[i]) / bb.mid[i]).filter(Number.isFinite);
  const wNow = last(widths);
  if (widths.slice(-120).filter((x) => x < wNow).length < 18) catalysts.push({ kind: "Indicator", title: "Volatility squeeze", detail: "Bollinger band width is near a 120-day low. Breakouts from squeezes tend to be sharp." });
  const cls = data.asset.assetClass;
  const hzDef = HORIZONS.find((h) => h.id === horizon)!;
  const now = Date.now();
  const dated = eventsFor(data.asset, now, hzDef.calendarDays);
  dated.forEach((e) => catalysts.push({
    kind: "Scheduled event", title: e.title, at: Date.parse(e.at), source: e.source, url: e.url,
    detail: e.note ?? "Scheduled release.",
  }));
  const calendarGaps: string[] = [];
  if (!usMacroApplies(data.asset)) calendarGaps.push(`No sourced event calendar covering ${data.asset.symbol} is connected, so upcoming event dates are unavailable.`);
  else if (now + hzDef.calendarDays * 86400_000 > Date.parse(`${CALENDAR_COVERS_UNTIL}T23:59:59Z`))
    calendarGaps.push(`The embedded event calendar (official Fed and BLS schedules, retrieved ${CALENDAR_RETRIEVED}) runs to ${CALENDAR_COVERS_UNTIL}; later events in this horizon are not listed.`);
  if (cls === "Stock" || cls === "ETF") calendarGaps.push("Company earnings and distribution dates are not loaded: no attributable earnings calendar is connected.");
  if (cls === "Crypto") calendarGaps.push("Token unlock and protocol upgrade dates are not loaded.");
  const sched =
    cls === "Crypto" ? ["US CPI and FOMC decisions move crypto with risk assets", "Token unlocks and protocol upgrades"]
    : cls === "Forex" ? ["Central bank rate decisions for both currencies", "CPI, payrolls and PMI releases"]
    : cls === "Commodity" ? ["Weekly inventory reports", "Producer group meetings and supply announcements"]
    : ["Quarterly earnings and guidance", "US CPI, payrolls and FOMC decisions"];
  sched.forEach((s) => catalysts.push({ kind: "Event to watch", title: s, detail: "Undated theme for this asset class. Check the official calendar before trading." }));

  const unavailable = Array.from(new Set(agents.flatMap((a) => a.unavailable).concat(data.notes, calendarGaps)));
  const hz = HORIZONS.find((h) => h.id === horizon)!;
  const top = [...active].sort((a, b) => Math.abs(b.score) * b.confidence - Math.abs(a.score) * a.confidence).slice(0, 2);
  const summary = [
    `${data.asset.name} (${data.asset.symbol}) screens ${stance.toLowerCase()} for the ${hz.label.toLowerCase()} horizon (${hz.span}) with a consensus score of ${score > 0 ? "+" : ""}${score} and ${confidence}% confidence. ${active.length} of ${agents.length} agents had enough data; ${Math.round(agreement * 100)}% of them agree with the verdict.`,
    `Strongest inputs: ${top.map((a) => `${a.name.toLowerCase()} (${a.summary.replace(/\.$/, "")})`).join("; ")}.`,
    `Key levels are support at ${fmtPrice(support.price)} and resistance at ${fmtPrice(resistance.price)}. The base-case scenario path ends near ${fmtPrice(end.base)} (${pct(end.base) >= 0 ? "+" : ""}${pct(end.base).toFixed(1)}%), inside a one-standard-deviation envelope of ${fmtPrice(end.bear)} to ${fmtPrice(end.bull)}.`,
    challenges[0] ? `Main caution: ${challenges[0]}` : "No major caution was raised by the orchestrator.",
  ];

  return {
    id: `${data.asset.symbol}-${Date.now().toString(36)}`,
    createdAt: Date.now(),
    horizon, data, price,
    change1d: (price / ctx.closes[ctx.closes.length - 2] - 1) * 100,
    lastBarTime: last(data.candles).t,
    agents,
    consensus: { score, stance, confidence, agreement, coverage },
    agreements, disagreements, challenges, path, scenarios,
    levels: { supports: supports.map((s) => s.price), resistances: resistances.map((s) => s.price), support: support.price, resistance: resistance.price, invalidation: inval },
    setups, catalysts, summary, unavailable,
    engine: { mode: agents.some((a) => a.engine === "model") ? "model" : "quant", modelCalls: 0, modelFailures: 0 },
  };
}

/** Fewest daily bars an analysis accepts; checkout validates imported files against it. */
export const MIN_BARS = 60;

/** Short provenance badge for the dashboard. */
export function engineBadge(e: Engine, previewLabel: string): string {
  if (e.mode === "model") return "AI model review";
  if (e.mode === "synthesis") return "AI synthesis with rule-based specialist scores";
  return e.modelCalls > 0 ? "Rule-based fallback" : previewLabel;
}

/** One-sentence provenance for the dashboard and PDF, naming the synthesis model and any fallbacks. */
export function engineSentence(e: Engine): string {
  const calls = `${e.modelCalls} model ${e.modelCalls === 1 ? "call" : "calls"}, ${e.modelFailures} fell back to rule-based results`;
  if (e.mode === "model") return `Engine: specialist agents reviewed by separate AI models${e.orchestratorModel ? `; synthesis by ${e.orchestratorModel}` : "; rule-based synthesis"}. ${calls}.`;
  if (e.mode === "synthesis") return `Engine: AI synthesis by ${e.orchestratorModel} with rule-based specialist scores. ${calls}.`;
  if (e.modelCalls > 0) return `Engine: rule-based fallback. ${e.modelCalls} model ${e.modelCalls === 1 ? "call was" : "calls were"} attempted and ${e.modelFailures === e.modelCalls ? "all" : e.modelFailures} failed, so the scores and synthesis shown are rule-based.`;
  return "Engine: Quantitative research preview. Agents are rule-based quantitative models; no AI model was called.";
}

export interface AnalyseOptions {
  /** Operator inference endpoint and per-agent models; omitted = quantitative research preview. */
  inference?: InferenceConfig;
  signal?: AbortSignal;
  /** Fires when a specialist is dispatched (all at once with inference, one by one without). */
  onAgentStart?: (id: string) => void;
  /** Fires before the orchestrator starts cross-checking, ahead of any synthesis call. */
  onSynthesis?: () => void;
}

/**
 * Runs every agent then the orchestrator; onAgent fires as each agent finishes.
 * With an inference config each specialist is reviewed by its own model, in
 * parallel and independently, and the orchestrator model writes the synthesis.
 */
export async function analyse(
  data: MarketData,
  horizon: Horizon,
  onAgent?: (r: AgentResult, index: number) => void,
  pace = 0,
  opts: AnalyseOptions = {},
): Promise<Report> {
  if (data.candles.length < MIN_BARS) throw new Error(`Only ${data.candles.length} daily bars were returned; at least ${MIN_BARS} are needed.`);
  const ctx = buildContext(data, horizon);
  const inf = opts.inference;
  let calls = 0;
  let failures = 0;
  if (!inf) {
    const results: AgentResult[] = [];
    for (let i = 0; i < AGENTS.length; i++) {
      opts.onAgentStart?.(AGENTS[i].id);
      if (pace) await new Promise((res) => setTimeout(res, pace));
      const r = runAgent(AGENTS[i].id, ctx);
      results.push(r);
      onAgent?.(r, i);
    }
    opts.onSynthesis?.();
    if (pace) await new Promise((res) => setTimeout(res, pace));
    return consolidate(ctx, results);
  }
  const digest = dataDigest(data, horizon);
  AGENTS.forEach((a) => opts.onAgentStart?.(a.id));
  const results = await Promise.all(AGENTS.map(async (a, i) => {
    const out = await reviewAgent(inf, runAgent(a.id, ctx), a.blurb, digest, opts.signal);
    if (out.called) calls++;
    if (out.failed) failures++;
    onAgent?.(out.result, i);
    return out.result;
  }));
  const base = consolidate(ctx, results);
  opts.onSynthesis?.();
  const syn = await synthesise(inf, base, digest, opts.signal);
  if (syn.called) calls++;
  if (syn.failed) failures++;
  return {
    ...syn.report,
    engine: {
      mode: results.some((r) => r.engine === "model") ? "model" : syn.called && !syn.failed ? "synthesis" : "quant",
      orchestratorModel: syn.called && !syn.failed ? inf.models.orchestrator : undefined,
      modelCalls: calls, modelFailures: failures,
    },
  };
}
