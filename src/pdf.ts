import type { Report } from "./analysis/orchestrator";
import { fmtPrice } from "./analysis/indicators";
import { HORIZONS } from "./data/types";

const utc = (ms: number) => new Date(ms).toISOString().replace("T", " ").slice(0, 16) + " UTC";
/** jsPDF's built-in fonts are Latin-1 only; swap characters they cannot draw. */
const latin = (s: string) => s.replace(/[−–—]/g, "-").replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/…/g, "...").replace(/[^\x00-\xff]/g, "");

export function reportFileName(r: Report) {
  return `${r.data.asset.symbol.replace(/[^A-Za-z0-9]+/g, "-")}-${r.horizon}-assessment-${new Date(r.createdAt).toISOString().slice(0, 10)}.pdf`;
}

export async function buildPdf(r: Report) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 48;
  let yy = M;
  const ensure = (h: number) => { if (yy + h > H - M) { doc.addPage(); yy = M; } };
  const text = (s: string, size = 10, style: "normal" | "bold" = "normal", color: [number, number, number] = [30, 34, 42]) => {
    doc.setFont("helvetica", style);
    doc.setFontSize(size);
    doc.setTextColor(...color);
    const lines = doc.splitTextToSize(latin(s), W - 2 * M) as string[];
    lines.forEach((ln) => { ensure(size * 1.4); doc.text(ln, M, yy + size); yy += size * 1.4; });
  };
  const gap = (h = 8) => { yy += h; };
  const heading = (s: string) => { gap(10); ensure(40); text(s, 13, "bold"); gap(4); };
  const hz = HORIZONS.find((h) => h.id === r.horizon)!;
  const a = r.data.asset;

  text(`${a.symbol} · ${a.name}`.replace("·", "-"), 18, "bold");
  text(`${hz.label} (${hz.span}) market assessment`, 11, "normal", [80, 88, 102]);
  gap(6);
  text(`Report generated ${utc(r.createdAt)}. Latest daily bar ${utc(r.lastBarTime * 1000).slice(0, 10)}. Data fetched ${utc(r.data.fetchedAt)}. Source: ${r.data.source}.`, 9, "normal", [80, 88, 102]);
  text(r.engine.mode === "model"
    ? `Engine: specialist agents reviewed by separate AI models${r.engine.orchestratorModel ? `; synthesis by ${r.engine.orchestratorModel}` : ""}. ${r.engine.modelCalls} model calls, ${r.engine.modelFailures} failed and fell back to quantitative results.`
    : "Engine: Quantitative research preview. Agents are rule-based quantitative models; no AI model was called.", 9, "bold", [80, 88, 102]);
  if (r.data.mode === "simulated") text("SIMULATED DATA: prices in this report were generated to preview the method and are not market data for this asset.", 9, "bold", [170, 40, 40]);
  gap(10);
  const sc = r.consensus;
  const col: [number, number, number] = sc.stance === "Bullish" ? [20, 140, 90] : sc.stance === "Bearish" ? [200, 50, 60] : [160, 120, 20];
  text(`Verdict: ${sc.stance}`, 16, "bold", col);
  text(`Consensus score ${sc.score > 0 ? "+" : ""}${sc.score} of 100 · confidence ${sc.confidence}% · agreement ${Math.round(sc.agreement * 100)}% · data coverage ${Math.round(sc.coverage * 100)}%`.replace(/·/g, "|"), 10);
  text(`Last price ${fmtPrice(r.price)} (${r.change1d >= 0 ? "+" : "-"}${Math.abs(r.change1d).toFixed(2)}% on the day)`, 10);

  // Price sparkline with scenario envelope
  gap(10);
  ensure(150);
  const cx = M, cw = W - 2 * M, ch = 130, cy = yy;
  const bars = r.data.candles.slice(-180);
  const vals = bars.map((b) => b.c).concat(r.path.flatMap((p) => [p.bull, p.bear]));
  const lo = Math.min(...vals), hi = Math.max(...vals);
  const t0 = bars[0].t, t1 = r.path[r.path.length - 1].t;
  const X = (t: number) => cx + ((t - t0) / (t1 - t0)) * cw;
  const Y = (p: number) => cy + ch - ((p - lo) / (hi - lo || 1)) * ch;
  doc.setDrawColor(220, 224, 230); doc.setLineWidth(0.5); doc.rect(cx, cy, cw, ch);
  doc.setDrawColor(37, 99, 235); doc.setLineWidth(1);
  for (let i = 1; i < bars.length; i++) doc.line(X(bars[i - 1].t), Y(bars[i - 1].c), X(bars[i].t), Y(bars[i].c));
  const drawPath = (k: "bull" | "base" | "bear", c: [number, number, number]) => {
    doc.setDrawColor(...c);
    doc.setLineDashPattern([3, 2], 0);
    for (let i = 1; i < r.path.length; i++) doc.line(X(r.path[i - 1].t), Y(r.path[i - 1][k]), X(r.path[i].t), Y(r.path[i][k]));
    doc.setLineDashPattern([], 0);
  };
  drawPath("bull", [20, 140, 90]); drawPath("base", [60, 60, 70]); drawPath("bear", [200, 50, 60]);
  yy = cy + ch + 4;
  text("Closing prices for the last 180 bars, then bull, base and bear scenario paths (dashed). Scenarios come from a volatility model and are not predictions.", 8, "normal", [100, 108, 120]);

  heading("Executive summary");
  r.summary.forEach((p) => { text(p, 10); gap(4); });

  heading("Agent scores");
  r.agents.forEach((ag) => {
    ensure(30);
    text(`${ag.name}: ${ag.stance}${ag.confidence ? `, score ${ag.score > 0 ? "+" : ""}${ag.score}, confidence ${ag.confidence}%` : ""}`, 10, "bold");
    text(ag.confidence ? ag.findings.join(" ") : ag.summary, 9, "normal", [60, 66, 78]);
    text(ag.engine === "model" ? `Model: ${ag.model}` : `Model: ${ag.method}, rule-based (no AI model called)`, 8, "normal", [100, 108, 120]);
    gap(4);
  });

  heading("Consensus and disagreements");
  r.agreements.forEach((s) => text(`- ${s}`, 9));
  r.disagreements.forEach((s) => text(`- ${s}`, 9));
  heading("Orchestrator challenges");
  (r.challenges.length ? r.challenges : ["None raised."]).forEach((s) => text(`- ${s}`, 9));

  heading("Scenarios");
  r.scenarios.forEach((s) => text(`${s.name}: ${fmtPrice(s.target)} (${s.changePct >= 0 ? "+" : "-"}${Math.abs(s.changePct).toFixed(1)}%). Trigger: ${s.trigger} Invalidation: ${s.invalidation}`, 9));
  text(`Support ${fmtPrice(r.levels.support)}, resistance ${fmtPrice(r.levels.resistance)}, invalidation ${fmtPrice(r.levels.invalidation)}.`, 9);

  heading("Potential setups");
  r.setups.forEach((s) => {
    text(`${s.name} (${s.direction})`, 10, "bold");
    text(`Entry ${fmtPrice(s.entry[0])} to ${fmtPrice(s.entry[1])}, stop ${fmtPrice(s.stop)}, targets ${s.targets.map(fmtPrice).join(" / ")}, reward to risk ${s.rr.toFixed(2)}. ${s.note} Risks: ${s.risks.join(" ")}`, 9);
    gap(4);
  });

  heading("Catalysts and key events");
  const datedEv = r.catalysts.filter((c) => c.at);
  if (datedEv.length) datedEv.forEach((c) => text(`- ${utc(c.at!).slice(0, 16)} UTC  ${c.title}. ${c.detail} Source: ${c.source} (${c.url})`, 9));
  else text("Upcoming event dates unavailable for this instrument and horizon.", 9, "bold");
  r.catalysts.filter((c) => !c.at && c.kind !== "Event to watch").forEach((c) => text(`- ${c.title}: ${c.detail}`, 9));
  const watch = r.catalysts.filter((c) => c.kind === "Event to watch");
  if (watch.length) { text("Events to watch (undated):", 9, "bold"); watch.forEach((c) => text(`- ${c.title}`, 9)); }

  heading("Unavailable information");
  r.unavailable.forEach((u) => text(`- ${u}`, 9));

  gap(12);
  text(r.engine.mode === "model" ? "This report combines quantitative models with AI model reviews, for research" : "This report is generated by rule-based quantitative models (research preview) for research and education. It is not investment advice, and scenario paths are not forecasts. Markets can move against every scenario shown.", 8, "normal", [100, 108, 120]);

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFontSize(8); doc.setTextColor(130, 136, 148);
    doc.text(latin(`Quorum - ${a.symbol} - page ${i} of ${pages}`), M, H - 24);
  }
  return doc;
}

export async function downloadPdf(r: Report) {
  const doc = await buildPdf(r);
  doc.save(reportFileName(r));
}
