import { useEffect, useRef, useState } from "react";
import { AGENTS, type AgentResult } from "../analysis/agents";
import { analyse, type Report } from "../analysis/orchestrator";
import { loadMarketData } from "../data/providers";
import type { Asset, Horizon } from "../data/types";
import type { DataChoice } from "./Checkout";
import { AGENT_MODELS, INFERENCE_URL, PREVIEW_LABEL, inferenceConnected } from "../config";
import { Stepper } from "./Stepper";

interface Props {
  asset: Asset;
  horizon: Horizon;
  /** Data mode for this run: live feed, imported CSV or simulated prices. */
  mode: DataChoice;
  csv: { name: string; text: string } | null;
  pace?: number;
  onDone: (r: Report) => void;
  onBack: () => void;
  onSimulate: () => void;
}

type Phase = "data" | "agents" | "orchestrator" | "ready" | "error";

export function Progress({ asset, horizon, mode, csv, pace = 260, onDone, onBack, onSimulate }: Props) {
  const [phase, setPhase] = useState<Phase>("data");
  // Keyed by agent id: parallel specialists finish in any order.
  const [results, setResults] = useState<Record<string, AgentResult>>({});
  const [started, setStarted] = useState<Record<string, true>>({});
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState("Loading market data…");
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    const ctrl = new AbortController();
    let cancelled = false;
    setPhase("data");
    setResults({});
    setStarted({});
    setError("");
    setStatus("Loading market data…");
    (async () => {
      try {
        const data = await loadMarketData(asset, { mode, csvText: csv?.text, csvName: csv?.name, signal: ctrl.signal });
        if (cancelled) return;
        setPhase("agents");
        setStatus(`Loaded ${data.candles.length} daily bars from ${data.source}. Agents are running.`);
        const report = await analyse(data, horizon, (r) => {
          if (cancelled) return;
          setResults((prev) => ({ ...prev, [r.id]: r }));
          setStatus(`${r.name} finished: ${r.stance}.`);
        }, inferenceConnected ? 0 : pace, {
          signal: ctrl.signal,
          inference: inferenceConnected ? { url: INFERENCE_URL, models: AGENT_MODELS } : undefined,
          onAgentStart: (agentId) => { if (!cancelled) setStarted((prev) => ({ ...prev, [agentId]: true })); },
          onSynthesis: () => {
            if (cancelled) return;
            setPhase("orchestrator");
            setStatus("Orchestrator is cross-checking the agents.");
          },
        });
        if (cancelled) return;
        setPhase("ready");
        setStatus("Report ready.");
        setTimeout(() => !cancelled && done.current(report), pace);
      } catch (e) {
        if (cancelled || ctrl.signal.aborted) return;
        const msg = e instanceof Error ? e.message : String(e);
        setPhase("error");
        setError(msg === "Failed to fetch" ? "The market data service could not be reached. Check your connection and try again." : msg);
        setStatus("Analysis stopped.");
      }
    })();
    return () => { cancelled = true; ctrl.abort(); };
  }, [asset, horizon, mode, csv, attempt, pace]);

  const finished = Object.keys(results).length;
  // 100% only once the synthesis (or its rule-based fallback) is ready.
  const pct = phase === "data" ? 4 : phase === "error" ? 0 : Math.round(((finished + (phase === "ready" ? 1 : 0)) / (AGENTS.length + 1)) * 100);

  return (
    <section className="flow" aria-labelledby="flow-title">
      <Stepper current={3} />
      <h1 id="flow-title" tabIndex={-1}>Analyzing {asset.symbol}</h1>
      <div className="panel" aria-busy={phase !== "error" && phase !== "ready"}>
        <div className="panel-head">
          <h2>{inferenceConnected ? "Agent swarm" : `Agent swarm · ${PREVIEW_LABEL}`}</h2>
          <p className="num">{pct}%</p>
        </div>
        <div className="progress-bar" role="progressbar" aria-label="Analysis progress" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><div style={{ width: `${pct}%` }} /></div>
        <p className="small secondary" style={{ marginTop: "var(--space-3)" }} role="status" aria-live="polite">{status}</p>
        <ul className="run-list" style={{ marginTop: "var(--space-3)" }}>
          {AGENTS.map((a) => {
            const r = results[a.id];
            const running = !r && !!started[a.id] && phase !== "error";
            return (
              <li key={a.id}>
                <span className={`dot ${r ? "done" : running ? "running" : ""}`} aria-hidden="true" />
                <span>{a.name}<span className="run-model">{inferenceConnected ? AGENT_MODELS[a.id] : a.method}</span></span>
                <span className="state">
                  {r ? (r.stance === "No data" ? "No data" : <><span className={stanceClass(r.stance)}>{r.stance}</span> <span className="num">{r.score > 0 ? "+" : ""}{r.score}</span></>) : running ? "Running" : "Queued"}
                </span>
              </li>
            );
          })}
          <li>
            <span className={`dot ${phase === "orchestrator" ? "running" : phase === "ready" ? "done" : ""}`} aria-hidden="true" />
            <span>Orchestrator<span className="run-model">{inferenceConnected ? AGENT_MODELS.orchestrator : "Rule-based consolidation"}</span></span>
            <span className="state">{phase === "orchestrator" ? "Cross-checking" : phase === "ready" ? "Done" : "Waits for all agents"}</span>
          </li>
        </ul>
      </div>
      {phase === "error" && (
        <div className="notice notice-error" role="alert">
          <p>{error}</p>
          <div className="actions" style={{ marginTop: "var(--space-3)" }}>
            <button type="button" className="btn btn-primary" onClick={() => setAttempt((n) => n + 1)}>Try again</button>
            <button type="button" className="btn" onClick={onSimulate}>Preview with simulated prices</button>
            <button type="button" className="btn btn-ghost" onClick={onBack}>Back</button>
          </div>
        </div>
      )}
    </section>
  );
}

export const stanceClass = (s: string) => (s === "Bullish" ? "c-bull" : s === "Bearish" ? "c-bear" : s === "Neutral" ? "c-neutral" : "c-none");
