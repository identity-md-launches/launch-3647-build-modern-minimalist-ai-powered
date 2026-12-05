import { useState } from "react";
import type { Report as R } from "../analysis/orchestrator";
import { fmtPct, fmtPrice } from "../analysis/indicators";
import { HORIZONS } from "../data/types";
import { PREVIEW_LABEL } from "../config";
import { engineBadge, engineSentence } from "../analysis/orchestrator";
import { downloadPdf } from "../pdf";
import { PriceChart } from "./PriceChart";
import { stanceClass } from "./Progress";
import { TradingViewWidget } from "./TradingView";

const utc = (ms: number) => new Date(ms).toISOString().replace("T", " ").slice(0, 16) + " UTC";
const arrow = (s: string) => (s === "Bullish" ? "▲" : s === "Bearish" ? "▼" : s === "Neutral" ? "◆" : "○");
const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n)}`;

function Diverge({ score, stance }: { score: number; stance: string }) {
  const w = Math.abs(score) / 2;
  const color = stance === "Bullish" ? "var(--color-bull)" : stance === "Bearish" ? "var(--color-bear)" : "var(--color-neutral)";
  return (
    <div className="diverge" aria-hidden="true">
      {stance !== "No data" && <span style={{ left: score >= 0 ? "50%" : `${50 - w}%`, width: `${Math.max(w, 0.8)}%`, background: color }} />}
    </div>
  );
}

export function Report({ report, onNew }: { report: R; onNew: () => void }) {
  const [busy, setBusy] = useState(false);
  const [pdfError, setPdfError] = useState("");
  const { data, consensus: c } = report;
  const a = data.asset;
  const hz = HORIZONS.find((h) => h.id === report.horizon)!;
  const markerLeft = `${50 + c.score / 2}%`;
  const dated = report.catalysts.filter((k) => k.at).sort((x, y) => x.at! - y.at!);
  const triggers = report.catalysts.filter((k) => !k.at && k.kind !== "Event to watch");
  const watch = report.catalysts.filter((k) => k.kind === "Event to watch");

  const onPdf = async () => {
    setBusy(true);
    setPdfError("");
    try { await downloadPdf(report); } catch (e) { setPdfError(`The PDF could not be created: ${e instanceof Error ? e.message : String(e)}`); }
    setBusy(false);
  };

  return (
    <article className="report" aria-labelledby="flow-title">
      <header className="report-head">
        <div className="report-title">
          <h1 id="flow-title" tabIndex={-1}><span className="num">{a.symbol}</span> {a.name}</h1>
          <span className={`badge ${data.mode === "live" ? "badge-live" : "badge-sim"}`}>
            {data.mode === "live" ? "Live data" : data.mode === "csv" ? "Imported data" : "Simulated data, not market prices"}
          </span>
          <span className={`badge ${report.engine.mode !== "quant" ? "badge-live" : "badge-sim"}`} title={engineSentence(report.engine)}>
            {engineBadge(report.engine, PREVIEW_LABEL)}
          </span>
        </div>
        <div className="quote">
          <span className="px num">{fmtPrice(report.price)}</span>
          <span className={`num ${report.change1d >= 0 ? "c-bull" : "c-bear"}`}>{fmtPct(report.change1d, 2)} on the day</span>
        </div>
        <p className="stamp">
          {a.assetClass} · {hz.label}, {hz.span} · {a.quote ? `Quoted in ${a.quote} · ` : ""}Latest daily bar {utc(report.lastBarTime * 1000).slice(0, 10)} · Fetched {utc(data.fetchedAt)} · {data.source}
        </p>
        <p className="stamp">{engineSentence(report.engine)}</p>
        <div className="actions">
          <button type="button" className="btn btn-primary" onClick={onPdf} disabled={busy}>{busy ? "Preparing PDF…" : "Download PDF report"}</button>
          <button type="button" className="btn" onClick={onNew}>Analyze another asset</button>
        </div>
        {pdfError && <p className="field-error" role="alert">{pdfError}</p>}
      </header>

      <div className="grid">
        <section className="panel verdict span-4" aria-labelledby="verdict-title">
          <h2 id="verdict-title" className="sr-only">Overall assessment</h2>
          <p className={`verdict-word ${stanceClass(c.stance)}`}><span aria-hidden="true">{arrow(c.stance)}</span>{c.stance}</p>
          <div>
            <div className="meter" role="img" aria-label={`Consensus score ${c.score} on a scale from minus 100 bearish to plus 100 bullish`}>
              <span className="meter-mark" style={{ left: markerLeft }} />
            </div>
            <div className="meter-scale" aria-hidden="true"><span>Bearish −100</span><span>0</span><span>+100 Bullish</span></div>
          </div>
          <dl className="stats">
            <div><dt>Score</dt><dd className="num">{signed(c.score)}</dd></div>
            <div><dt>Confidence</dt><dd className="num">{c.confidence}%</dd></div>
            <div><dt>Agreement</dt><dd className="num">{Math.round(c.agreement * 100)}%</dd></div>
          </dl>
          <p className="small muted">{Math.round(c.coverage * 10)} of 10 agents had data. Confidence falls when agents disagree or data is missing.</p>
        </section>

        <section className="panel span-8" aria-labelledby="summary-title">
          <div className="panel-head"><h2 id="summary-title">Executive summary</h2></div>
          <div className="exec">{report.summary.map((p, i) => <p key={i}>{p}</p>)}</div>
        </section>

        <section className="panel span-12" aria-labelledby="chart-title">
          <div className="panel-head"><h2 id="chart-title">Price chart and scenario paths</h2><p>Hover, tap or use arrow keys to read values</p></div>
          <PriceChart report={report} />
        </section>

        {report.data.asset.tv && (
          <>
            <section className="panel span-8" aria-labelledby="tv-title">
              <div className="panel-head"><h2 id="tv-title">TradingView chart</h2><p>Live market chart for {report.data.asset.tv}</p></div>
              <TradingViewWidget symbol={report.data.asset.tv} kind="advanced-chart" title={`TradingView chart for ${report.data.asset.symbol}`} />
            </section>
            <section className="panel span-4" aria-labelledby="tvta-title">
              <div className="panel-head"><h2 id="tvta-title">Outside rating</h2><p>TradingView technicals</p></div>
              <TradingViewWidget symbol={report.data.asset.tv} kind="technical-analysis" title={`TradingView technical rating for ${report.data.asset.symbol}`} height={420} />
              <p className="caption">An independent read from TradingView's own indicators. Compare it with the swarm's verdict; it is not part of the score.</p>
            </section>
          </>
        )}

        <section className="panel span-12" aria-labelledby="agents-title">
          <div className="panel-head"><h2 id="agents-title">Agent scores</h2><p>Open a row for the agent's findings</p></div>
          <div className="agent-head" aria-hidden="true">
            <span style={{ gridArea: "name" }}>Agent</span>
            <span style={{ gridArea: "stance" }}>Stance</span>
            <span className="h-bar">Score from −100 to +100</span>
            <span style={{ gridArea: "score", textAlign: "right" }}>Score</span>
            <span className="h-conf" style={{ gridArea: "conf", textAlign: "right" }}>Confidence</span>
          </div>
          {report.agents.map((ag) => (
            <details className="agent-row" key={ag.id}>
              <summary aria-label={`${ag.name}: ${ag.stance}${ag.confidence ? `, score ${ag.score}, confidence ${ag.confidence}%` : ""}`}>
                <span className="a-name">
                  <svg className="chev" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M4 2l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
                  <span className="a-label"><strong>{ag.name}</strong><span className="a-model">{ag.engine === "model" ? ag.model : `${ag.method} · ${ag.fallbackFrom ? "rule-based fallback" : "rule-based"}`}</span></span>
                </span>
                <span className={`a-stance ${stanceClass(ag.stance)}`}><span aria-hidden="true">{arrow(ag.stance)} </span>{ag.stance}</span>
                <span className="a-bar"><Diverge score={ag.score} stance={ag.stance} /></span>
                <span className="a-score num">{ag.confidence ? signed(ag.score) : "–"}</span>
                <span className="a-conf num">{ag.confidence}%</span>
              </summary>
              <div className="agent-body">
                <p>{ag.summary}</p>
                {ag.findings.length > 0 && <ul>{ag.findings.map((f, i) => <li key={i}>{f}</li>)}</ul>}
                {ag.unavailable.length > 0 && (
                  <div><h3>Unavailable</h3><ul>{ag.unavailable.map((u, i) => <li key={i}>{u}</li>)}</ul></div>
                )}
                <p className="caption">
                  {ag.engine === "model"
                    ? `Model: ${ag.model}, called through the operator's inference service, with ${ag.method.toLowerCase()} evidence as input.`
                    : ag.fallbackFrom
                      ? `Model: ${ag.method}, a rule-based quantitative model run in your browser, shown as a fallback because ${ag.fallbackFrom} did not return a usable review.`
                      : `Model: ${ag.method}, a rule-based quantitative model run in your browser. No AI model was called for this agent.`}
                </p>
              </div>
            </details>
          ))}
        </section>

        <section className="panel span-6" aria-labelledby="consensus-title">
          <div className="panel-head"><h2 id="consensus-title">Consensus and disagreements</h2></div>
          <div className="block"><h3>Where agents stand</h3><ul className="list">{report.agreements.map((s, i) => <li key={i}>{s}</li>)}</ul></div>
          <div className="block"><h3>Disagreements</h3><ul className="list">{report.disagreements.map((s, i) => <li key={i}>{s}</li>)}</ul></div>
          <div className="block"><h3>Orchestrator challenges</h3>
            {report.challenges.length ? <ul className="list">{report.challenges.map((s, i) => <li key={i}>{s}</li>)}</ul> : <p className="small muted">No challenges raised.</p>}
          </div>
        </section>

        <section className="panel span-6" aria-labelledby="scen-title">
          <div className="panel-head"><h2 id="scen-title">Scenarios at the horizon</h2><p>Not predictions</p></div>
          <div className="table-wrap">
            <table>
              <thead><tr><th scope="col">Scenario</th><th scope="col" className="r">Level</th><th scope="col" className="r">Change</th></tr></thead>
              <tbody>
                {report.scenarios.map((s) => (
                  <tr key={s.name}>
                    <th scope="row" className={s.name === "Bull case" ? "c-bull" : s.name === "Bear case" ? "c-bear" : ""} style={{ fontWeight: 500 }}>{s.name}</th>
                    <td className="r num">{fmtPrice(s.target)}</td>
                    <td className="r num">{fmtPct(s.changePct)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {report.scenarios.map((s) => (
            <div className="catalyst" key={s.name} style={{ borderTop: 0 }}>
              <strong>{s.name}</strong>
              <span className="secondary">Trigger: {s.trigger}</span>
              <span className="muted">Invalidation: {s.invalidation}</span>
            </div>
          ))}
          <p className="caption" style={{ marginTop: "var(--space-3)" }}>
            Bull and bear paths are one standard deviation of recent daily volatility around the base path, about a two-in-three range if volatility holds. Support {fmtPrice(report.levels.support)}, resistance {fmtPrice(report.levels.resistance)}, invalidation {fmtPrice(report.levels.invalidation)}.
          </p>
        </section>

        <section className="panel span-6" aria-labelledby="setups-title">
          <div className="panel-head"><h2 id="setups-title">Potential trading setups</h2></div>
          {report.setups.map((s) => (
            <div className="setup" key={s.name}>
              <h3>{s.name} <span className={`badge ${s.direction === "Long" ? "badge-live" : s.direction === "Short" ? "" : "badge-sim"}`}>{s.direction}</span></h3>
              <dl className="kv">
                <div><dt>Entry zone</dt><dd className="num">{fmtPrice(s.entry[0])} to {fmtPrice(s.entry[1])}</dd></div>
                <div><dt>Stop</dt><dd className="num">{fmtPrice(s.stop)}</dd></div>
                <div><dt>Targets</dt><dd className="num">{s.targets.map(fmtPrice).join(", ")}</dd></div>
                <div><dt>Reward to risk</dt><dd className="num">{s.rr.toFixed(2)}</dd></div>
              </dl>
              <p className="secondary">{s.note}</p>
              <ul className="list">{s.risks.map((r, i) => <li key={i}>{r}</li>)}</ul>
            </div>
          ))}
        </section>

        <section className="panel span-6" aria-labelledby="cat-title">
          <div className="panel-head"><h2 id="cat-title">Upcoming catalysts and key events</h2></div>
          <div className="block">
            <h3>Scheduled dates</h3>
            {dated.length ? dated.map((k, i) => (
              <div className="catalyst" key={`d${i}`}>
                <strong><time dateTime={new Date(k.at!).toISOString()} className="num">{utc(k.at!)}</time> · {k.title}</strong>
                <span className="secondary">{k.detail}</span>
                <span className="caption">Source: <a href={k.url} target="_blank" rel="noopener noreferrer">{k.source}</a></span>
              </div>
            )) : <p className="secondary">Upcoming event dates unavailable for {a.symbol} in this horizon.</p>}
          </div>
          <div className="block">
            <h3>Price and indicator triggers</h3>
            {triggers.map((k, i) => (
              <div className="catalyst" key={`t${i}`}>
                <strong>{k.title}</strong>
                <span className="caption">{k.kind}</span>
                <span className="secondary">{k.detail}</span>
              </div>
            ))}
          </div>
          {watch.length > 0 && (
            <div className="block">
              <h3>Events to watch</h3>
              <ul className="list">{watch.map((k, i) => <li key={`w${i}`}>{k.title} <span className="muted">(undated)</span></li>)}</ul>
            </div>
          )}
        </section>

        <section className="panel span-12" aria-labelledby="na-title">
          <div className="panel-head"><h2 id="na-title">Unavailable information</h2><p>What this report could not assess</p></div>
          <ul className="list">{report.unavailable.map((u, i) => <li key={i}>{u}</li>)}</ul>
        </section>
      </div>
    </article>
  );
}
