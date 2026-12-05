import type { Horizon, MarketData } from "../data/types";
import { HORIZONS } from "../data/types";
import { stanceOf, type AgentResult } from "./agents";
import { clamp, fmtPrice } from "./indicators";
import type { Report } from "./orchestrator";

/**
 * Model inference for the agent swarm. A static site cannot hold model keys, so
 * calls go to an operator-run proxy (VITE_AGENT_INFERENCE_URL). Each specialist is
 * reviewed by its own configured model from the same timestamped data and the
 * agent's quantitative evidence; the orchestrator model then writes the synthesis.
 * Nothing here runs unless the operator configures the endpoint.
 */
export interface InferenceConfig {
  url: string;
  models: Record<string, string>;
  /** Injected in tests. */
  fetchImpl?: typeof fetch;
}

type Msg = { role: "system" | "user"; content: string };

export async function chat(cfg: InferenceConfig, model: string, messages: Msg[], signal?: AbortSignal): Promise<string> {
  const f = cfg.fetchImpl ?? fetch;
  const res = await f(cfg.url, {
    method: "POST",
    signal,
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ model, messages, temperature: 0.2, max_tokens: 900 }),
  });
  if (!res.ok) throw new Error(`inference endpoint answered ${res.status}`);
  const body = (await res.json()) as { choices?: { message?: { content?: string } }[]; content?: { text?: string }[] };
  const text = body.choices?.[0]?.message?.content ?? body.content?.map((c) => c.text ?? "").join("") ?? "";
  if (!text.trim()) throw new Error("inference endpoint returned no text");
  return text;
}

/** Pulls the first JSON object out of a model reply. */
export function parseJsonObject(text: string): Record<string, unknown> {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("model reply had no JSON object");
  return JSON.parse(text.slice(start, end + 1)) as Record<string, unknown>;
}

const strings = (v: unknown, max: number) =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.trim() !== "").slice(0, max).map((x) => x.trim()) : [];

export function dataDigest(data: MarketData, horizon: Horizon): string {
  const hz = HORIZONS.find((h) => h.id === horizon)!;
  const c = data.candles;
  const lastBar = new Date(c[c.length - 1].t * 1000).toISOString().slice(0, 10);
  const closes = c.slice(-30).map((b) => fmtPrice(b.c)).join(", ");
  return [
    `Instrument: ${data.asset.symbol} (${data.asset.name}), class ${data.asset.assetClass}${data.asset.quote ? `, quoted in ${data.asset.quote}` : ""}.`,
    `Horizon: ${hz.label}, ${hz.span}.`,
    `Data: ${data.source}, ${data.mode === "simulated" ? "SIMULATED prices, not market data" : data.mode === "csv" ? "user-imported file" : "live public feed"}, ${c.length} daily bars, latest bar ${lastBar}, fetched ${new Date(data.fetchedAt).toISOString()}.`,
    `Open, high and low observed: ${data.rangeAvailable === false ? "no (closing prices only)" : "yes"}. Volume: ${c.slice(-30).every((b) => b.v !== null && b.v > 0) ? "yes" : "no"}.`,
    `Last 30 daily closes, oldest first: ${closes}.`,
    data.notes.length ? `Data notes: ${data.notes.join(" ")}` : "",
  ].filter(Boolean).join("\n");
}

const SYSTEM =
  "You are one specialist in a panel of independent market analysts. Use only the data in the message. " +
  "Do not invent news, earnings, events, prices or positioning you were not given; when evidence is missing say so. " +
  "Scenario language only: never promise outcomes. Reply with one JSON object and nothing else.";

/** Has the agent's own model review the evidence. Falls back to the quantitative result on failure. */
export async function reviewAgent(
  cfg: InferenceConfig, agent: AgentResult, blurb: string, digest: string, signal?: AbortSignal,
): Promise<{ result: AgentResult; called: boolean; failed: boolean }> {
  const model = cfg.models[agent.id];
  if (!model) return { result: agent, called: false, failed: false };
  if (agent.confidence === 0) {
    // Nothing to reason over: asking a model would invite invented facts.
    return { result: { ...agent, unavailable: [...agent.unavailable, `${model} was not called: this agent had no data to review.`] }, called: false, failed: false };
  }
  try {
    const text = await chat(cfg, model, [
      { role: "system", content: SYSTEM },
      {
        role: "user",
        content: `${digest}\n\nYour specialty: ${agent.name} (${blurb}).\nQuantitative evidence computed from the data:\n- ${agent.findings.join("\n- ")}\n` +
          (agent.unavailable.length ? `Unavailable inputs:\n- ${agent.unavailable.join("\n- ")}\n` : "") +
          `Quantitative score ${agent.score} (−100 bearish to +100 bullish), confidence ${agent.confidence}%.\n\n` +
          'Return {"score": integer -100..100, "confidence": integer 0..100, "summary": one sentence, "findings": up to 5 short sentences}.',
      },
    ], signal);
    const j = parseJsonObject(text);
    const score = Number(j.score);
    const confidence = Number(j.confidence);
    if (!Number.isFinite(score) || !Number.isFinite(confidence)) throw new Error("model reply had no numeric score");
    const s = Math.round(clamp(score, -100, 100));
    const cf = Math.round(clamp(confidence, 0, 100));
    const findings = strings(j.findings, 5);
    return {
      result: {
        ...agent, engine: "model", model,
        score: cf === 0 ? 0 : s, confidence: cf, stance: stanceOf(s, cf),
        summary: typeof j.summary === "string" && j.summary.trim() ? j.summary.trim() : agent.summary,
        findings: [...findings, ...agent.findings.map((x) => `Quantitative input: ${x}`)],
      },
      called: true, failed: false,
    };
  } catch (e) {
    if (signal?.aborted) throw e;
    const why = e instanceof Error ? e.message : String(e);
    return {
      result: { ...agent, fallbackFrom: model, unavailable: [...agent.unavailable, `${model} did not return a usable review (${why}); the quantitative result is shown instead.`] },
      called: true, failed: true,
    };
  }
}

/** The orchestrator model cross-checks the panel and writes the executive summary. */
export async function synthesise(cfg: InferenceConfig, report: Report, digest: string, signal?: AbortSignal): Promise<{ report: Report; called: boolean; failed: boolean }> {
  const model = cfg.models.orchestrator;
  if (!model) return { report, called: false, failed: false };
  try {
    const panel = report.agents.map((a) => `${a.name} [${a.engine === "model" ? a.model : "quantitative"}]: ${a.stance}, score ${a.score}, confidence ${a.confidence}%. ${a.summary}`).join("\n");
    const text = await chat(cfg, model, [
      { role: "system", content: SYSTEM.replace("one specialist in a panel of independent market analysts", "the orchestrator who cross-checks and challenges a panel of analysts") },
      {
        role: "user",
        content: `${digest}\n\nPanel results:\n${panel}\n\nWeighted consensus: ${report.consensus.stance}, score ${report.consensus.score}, confidence ${report.consensus.confidence}%.\n` +
          `Scenario path ends: bull ${fmtPrice(report.scenarios[0].target)}, base ${fmtPrice(report.scenarios[1].target)}, bear ${fmtPrice(report.scenarios[2].target)}.\n` +
          `Rule-based challenges already raised:\n- ${report.challenges.join("\n- ") || "none"}\n\n` +
          'Return {"summary": 3 or 4 short paragraphs as strings, "challenges": up to 4 sentences naming where agents disagree or evidence is weak}.',
      },
    ], signal);
    const j = parseJsonObject(text);
    const summary = strings(j.summary, 4);
    if (!summary.length) throw new Error("model reply had no summary");
    const extra = strings(j.challenges, 4).map((x) => `${model}: ${x}`);
    return { report: { ...report, summary, challenges: [...report.challenges, ...extra] }, called: true, failed: false };
  } catch (e) {
    if (signal?.aborted) throw e;
    const why = e instanceof Error ? e.message : String(e);
    return { report: { ...report, unavailable: [...report.unavailable, `Orchestrator model ${model} did not return a synthesis (${why}); the rule-based synthesis is shown.`] }, called: true, failed: true };
  }
}
