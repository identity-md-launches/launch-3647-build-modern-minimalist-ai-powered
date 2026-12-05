import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { Report } from "../analysis/orchestrator";
import { bollinger, fmtPrice, rollingVwap, sma } from "../analysis/indicators";

type Overlay = "sma20" | "sma50" | "sma200" | "bb" | "vwap" | "levels" | "scenarios";
const RANGES = [
  { id: "3M", days: 92 },
  { id: "6M", days: 183 },
  { id: "1Y", days: 366 },
] as const;

const COLORS = {
  sma20: "#e3b341",
  sma50: "#8fb4ff",
  sma200: "#c792ea",
  bb: "#5c6b82",
  vwap: "#4dd0e1",
  bull: "var(--color-bull)",
  bear: "var(--color-bear)",
  base: "#e7eaf0",
};

const OVERLAYS: { id: Overlay; label: string; color: string }[] = [
  { id: "sma20", label: "SMA 20", color: COLORS.sma20 },
  { id: "sma50", label: "SMA 50", color: COLORS.sma50 },
  { id: "sma200", label: "SMA 200", color: COLORS.sma200 },
  { id: "bb", label: "Bollinger", color: COLORS.bb },
  { id: "vwap", label: "VWAP 20", color: COLORS.vwap },
  { id: "levels", label: "Key levels", color: "#a3acbb" },
  { id: "scenarios", label: "Scenarios", color: COLORS.base },
];

const day = (t: number) => new Date(t * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
let measureCtx: CanvasRenderingContext2D | null | undefined;
/** Width in px of a 12px axis label, measured with the page font; a safe estimate without canvas. */
export function labelWidth(s: string): number {
  if (measureCtx === undefined) {
    try {
      const ctx = typeof document !== "undefined" && !/jsdom/i.test(navigator.userAgent) ? document.createElement("canvas").getContext("2d") : null;
      if (ctx) ctx.font = `12px ${getComputedStyle(document.body).fontFamily || "sans-serif"}`;
      measureCtx = ctx;
    } catch { measureCtx = null; }
  }
  const est = s.length * 7.4;
  return measureCtx ? Math.max(measureCtx.measureText(s).width * 1.04, est * 0.8) : est;
}

const fmtVol = (v: number) => (v >= 1e9 ? `${(v / 1e9).toFixed(2)}B` : v >= 1e6 ? `${(v / 1e6).toFixed(2)}M` : v >= 1e3 ? `${(v / 1e3).toFixed(1)}K` : v.toFixed(0));

export function PriceChart({ report }: { report: Report }) {
  const candles = report.data.candles;
  const hasVolume = candles.slice(-30).every((b) => b.v !== null && b.v > 0);
  const isFxRef = report.data.asset.feed === "frankfurter" && report.data.mode === "live";
  const hasRange = report.data.rangeAvailable ?? !isFxRef;
  const [range, setRange] = useState<(typeof RANGES)[number]["id"]>(report.horizon === "long" ? "1Y" : "6M");
  const [on, setOn] = useState<Set<Overlay>>(() => new Set<Overlay>(["sma50", "levels", "scenarios"]));
  const [cursor, setCursor] = useState<number | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const closes = useMemo(() => candles.map((b) => b.c), [candles]);
  const series = useMemo(() => ({
    sma20: sma(closes, 20), sma50: sma(closes, 50), sma200: sma(closes, 200),
    bb: bollinger(closes), vwap: hasVolume ? rollingVwap(candles) : [],
  }), [closes, candles, hasVolume]);

  const height = width < 600 ? 300 : 380;
  const padT = 10;
  const padB = 24;
  const lastT = candles[candles.length - 1].t;
  const rangeDays = RANGES.find((r) => r.id === range)!.days;
  const startIdx = Math.max(0, candles.findIndex((b) => b.t >= lastT - rangeDays * 86400));
  const vis = candles.slice(startIdx);
  const showScen = on.has("scenarios");
  const path = showScen ? report.path : [];
  const endT = showScen ? path[path.length - 1].t : lastT;
  const t0 = vis[0].t;
  const volH = hasVolume ? Math.round((height - padT - padB) * 0.16) : 0;
  const priceH = height - padT - padB - volH - (hasVolume ? 8 : 0);
  const spanT = Math.max(endT - t0, 86400);
  const ys: number[] = [];
  vis.forEach((b) => ys.push(b.l, b.h));
  const pushVis = (arr: number[]) => arr.slice(startIdx).forEach((v) => Number.isFinite(v) && ys.push(v));
  if (on.has("sma20")) pushVis(series.sma20);
  if (on.has("sma50")) pushVis(series.sma50);
  if (on.has("sma200")) pushVis(series.sma200);
  if (on.has("bb")) { pushVis(series.bb.upper); pushVis(series.bb.lower); }
  if (on.has("vwap") && hasVolume) pushVis(series.vwap);
  if (showScen) path.forEach((p) => ys.push(p.bull, p.bear));
  if (on.has("levels")) ys.push(report.levels.support, report.levels.resistance, report.levels.invalidation);
  let lo = Math.min(...ys);
  let hi = Math.max(...ys);
  const padY = (hi - lo) * 0.05 || hi * 0.01;
  lo -= padY;
  hi += padY;
  const y = (p: number) => padT + (1 - (p - lo) / (hi - lo)) * priceH;
  const ticks = 5;
  const tickVals = Array.from({ length: ticks }, (_, i) => lo + ((hi - lo) * (i + 0.5)) / ticks);
  const visibleTicks = tickVals.filter((v) => Math.abs(y(report.price) - y(v)) > 18);
  // Axis gutter fits the widest label (ticks and the last-price marker) plus 16px,
  // so no digit is clipped at the SVG edge. Labels are right-aligned 8px inside it.
  const gutter = Math.ceil(Math.max(...visibleTicks.map((v) => labelWidth(fmtPrice(v))), labelWidth(fmtPrice(report.price))) + 16);
  const pad = { l: 4, r: Math.min(gutter, Math.round(width * 0.4)), t: padT, b: padB };
  const plotW = width - pad.l - pad.r;
  const x = (t: number) => pad.l + ((t - t0) / spanT) * plotW;
  const barW = Math.max(1, Math.min(10, (plotW / ((endT - t0) / 86400 + 1)) * 0.7));
  const maxV = hasVolume ? Math.max(...vis.map((b) => b.v ?? 0)) : 1;
  const volTop = padT + priceH + 8;
  const yv = (v: number) => volTop + volH - (v / maxV) * volH;

  const line = (arr: number[]) => {
    let d = "";
    for (let i = startIdx; i < arr.length; i++) {
      if (!Number.isFinite(arr[i])) continue;
      d += `${d ? "L" : "M"}${x(candles[i].t).toFixed(1)},${y(arr[i]).toFixed(1)}`;
    }
    return d;
  };
  const scenLine = (k: "bull" | "base" | "bear") => path.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)},${y(p[k]).toFixed(1)}`).join("");
  const band = showScen
    ? path.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)},${y(p.bull).toFixed(1)}`).join("") +
      [...path].reverse().map((p) => `L${x(p.t).toFixed(1)},${y(p.bear).toFixed(1)}`).join("") + "Z"
    : "";

  const monthTicks: number[] = [];
  {
    const d = new Date(t0 * 1000);
    d.setUTCDate(1); d.setUTCHours(0, 0, 0, 0);
    const stepM = width < 600 ? (rangeDays > 200 ? 3 : 2) : rangeDays > 200 ? 2 : 1;
    for (let m = 1; m < 30; m += 1) {
      const dt = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + m, 1) / 1000;
      if (dt > endT) break;
      if (m % stepM === 0) monthTicks.push(dt);
    }
  }

  // Cursor: index into vis (0..vis.length-1) or into path (vis.length + k)
  const total = vis.length + Math.max(0, path.length - 1);
  const cur = cursor === null ? null : Math.min(cursor, total - 1);
  const curT = cur === null ? null : cur < vis.length ? vis[cur].t : path[cur - vis.length + 1].t;

  const pick = (e: PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * width;
    const t = t0 + ((px - pad.l) / plotW) * spanT;
    let best = 0;
    let bestD = Infinity;
    vis.forEach((b, i) => { const dd = Math.abs(b.t - t); if (dd < bestD) { bestD = dd; best = i; } });
    path.slice(1).forEach((p, k) => { const dd = Math.abs(p.t - t); if (dd < bestD) { bestD = dd; best = vis.length + k; } });
    setCursor(best);
  };
  const onMove = pick;
  // Touch and pen taps fire no pointermove, so select the bar on pointer down and
  // keep it until the next tap or Escape. Mouse hover clears on leave.
  const onDown = (e: PointerEvent<SVGSVGElement>) => { if (e.pointerType !== "mouse") pick(e); };
  const onLeave = (e: PointerEvent<SVGSVGElement>) => { if (e.pointerType === "mouse") setCursor(null); };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      const dlt = e.key === "ArrowLeft" ? -1 : 1;
      setCursor((c) => Math.max(0, Math.min(total - 1, (c ?? vis.length - 1) + dlt)));
    } else if (e.key === "Home") { e.preventDefault(); setCursor(0); }
    else if (e.key === "End") { e.preventDefault(); setCursor(vis.length - 1); }
    else if (e.key === "Escape") setCursor(null);
  };

  const toggle = (o: Overlay) => setOn((s) => { const n = new Set(s); if (n.has(o)) n.delete(o); else n.add(o); return n; });

  const readoutBar = cur !== null && cur < vis.length ? vis[cur] : cur === null ? candles[candles.length - 1] : null;
  const readoutPath = cur !== null && cur >= vis.length ? path[cur - vis.length + 1] : null;

  return (
    <div>
      <div className="chart-controls">
        <div className="seg" role="group" aria-label="Time range">
          {RANGES.map((r) => (
            <button key={r.id} type="button" className="chip" aria-pressed={range === r.id} onClick={() => { setRange(r.id); setCursor(null); }}>{r.id}</button>
          ))}
        </div>
        <div className="seg" role="group" aria-label="Overlays">
          {OVERLAYS.map((o) => {
            const disabled = o.id === "vwap" && !hasVolume;
            return (
              <button key={o.id} type="button" className="chip" aria-pressed={on.has(o.id) && !disabled} disabled={disabled} onClick={() => toggle(o.id)} title={disabled ? "Needs volume data" : undefined}>
                <span className="swatch" style={{ background: o.color }} aria-hidden="true" />{o.label}
              </button>
            );
          })}
        </div>
      </div>
      <div className="readout num" aria-live="polite">
        {readoutBar && (
          <>
            <span>{day(readoutBar.t)}</span>
            {hasRange && <span><b>O</b> {fmtPrice(readoutBar.o)}</span>}
            {hasRange && <span><b>H</b> {fmtPrice(readoutBar.h)}</span>}
            {hasRange && <span><b>L</b> {fmtPrice(readoutBar.l)}</span>}
            <span><b>C</b> {fmtPrice(readoutBar.c)}</span>
            {readoutBar.v !== null && <span><b>V</b> {fmtVol(readoutBar.v)}</span>}
          </>
        )}
        {readoutPath && (
          <>
            <span>Scenario for {day(readoutPath.t)}</span>
            <span className="c-bull"><b>Bull</b> {fmtPrice(readoutPath.bull)}</span>
            <span><b>Base</b> {fmtPrice(readoutPath.base)}</span>
            <span className="c-bear"><b>Bear</b> {fmtPrice(readoutPath.bear)}</span>
          </>
        )}
      </div>
      <div
        className="chart-box"
        ref={boxRef}
        tabIndex={0}
        role="group"
        aria-label={`Daily price chart for ${report.data.asset.symbol}. Arrow keys move the cursor, Home and End jump to the first and latest bar.`}
        onKeyDown={onKey}
      >
        <svg viewBox={`0 0 ${width} ${height}`} height={height} onPointerMove={onMove} onPointerDown={onDown} onPointerLeave={onLeave} aria-hidden="true">
          {visibleTicks.map((v) => (
            <g key={v}>
              <line x1={pad.l} x2={pad.l + plotW} y1={y(v)} y2={y(v)} stroke="#1c2330" />
              <text x={width - 8} y={y(v) + 4} fontSize="12" fill="#8590a2" className="num" textAnchor="end">{fmtPrice(v)}</text>
            </g>
          ))}
          {monthTicks.map((t) => (
            <text key={t} x={x(t)} y={height - 6} fontSize="12" fill="#8590a2" textAnchor="middle">
              {new Date(t * 1000).toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" })}
            </text>
          ))}
          {showScen && (
            <g>
              <rect x={x(lastT)} y={pad.t} width={x(endT) - x(lastT)} height={priceH} fill="rgb(143 180 255 / 0.04)" />
              <line x1={x(lastT)} x2={x(lastT)} y1={pad.t} y2={pad.t + priceH} stroke="#343e4f" strokeDasharray="3 3" />
              <path d={band} fill="rgb(143 180 255 / 0.08)" />
              <path d={scenLine("bull")} fill="none" stroke={COLORS.bull} strokeWidth="1.5" strokeDasharray="5 4" />
              <path d={scenLine("base")} fill="none" stroke={COLORS.base} strokeWidth="1.5" strokeDasharray="5 4" />
              <path d={scenLine("bear")} fill="none" stroke={COLORS.bear} strokeWidth="1.5" strokeDasharray="5 4" />
            </g>
          )}
          {on.has("bb") && (
            <g fill="none" stroke={COLORS.bb} strokeWidth="1">
              <path d={line(series.bb.upper)} /><path d={line(series.bb.lower)} /><path d={line(series.bb.mid)} strokeDasharray="2 3" />
            </g>
          )}
          {hasVolume && vis.map((b, i) => (
            <rect key={`v${b.t}`} x={x(b.t) - barW / 2} y={yv(b.v ?? 0)} width={barW} height={volTop + volH - yv(b.v ?? 0)}
              fill={b.c >= (i ? vis[i - 1].c : b.o) ? "rgb(38 194 129 / 0.35)" : "rgb(242 84 91 / 0.35)"} />
          ))}
          {hasRange ? vis.map((b) => {
            const up = b.c >= b.o;
            const col = up ? "#26c281" : "#f2545b";
            return (
              <g key={b.t}>
                <line x1={x(b.t)} x2={x(b.t)} y1={y(b.h)} y2={y(b.l)} stroke={col} strokeWidth="1" />
                <rect x={x(b.t) - barW / 2} y={y(Math.max(b.o, b.c))} width={barW} height={Math.max(1, Math.abs(y(b.o) - y(b.c)))} fill={col} />
              </g>
            );
          }) : (
            <path d={vis.map((b, i) => `${i ? "L" : "M"}${x(b.t).toFixed(1)},${y(b.c).toFixed(1)}`).join("")} fill="none" stroke="#8fb4ff" strokeWidth="1.5" />
          )}
          {on.has("sma20") && <path d={line(series.sma20)} fill="none" stroke={COLORS.sma20} strokeWidth="1.25" />}
          {on.has("sma50") && <path d={line(series.sma50)} fill="none" stroke={COLORS.sma50} strokeWidth="1.25" />}
          {on.has("sma200") && <path d={line(series.sma200)} fill="none" stroke={COLORS.sma200} strokeWidth="1.25" />}
          {on.has("vwap") && hasVolume && <path d={line(series.vwap)} fill="none" stroke={COLORS.vwap} strokeWidth="1.25" />}
          {on.has("levels") && (() => {
            const levels: LevelInput[] = [
              { v: report.levels.resistance, c: "#f2545b", label: "Resistance", below: false },
              { v: report.levels.support, c: "#26c281", label: "Support", below: false },
              { v: report.levels.invalidation, c: "#e3b341", label: "Invalidation", below: true },
            ];
            return (
              <g>
                {levels.map((l) => (
                  <line key={l.label} x1={pad.l} x2={pad.l + plotW} y1={y(l.v)} y2={y(l.v)} stroke={l.c} strokeDasharray="6 4" strokeWidth="1" opacity="0.8" />
                ))}
                {layoutLevelLabels(levels, y).map((t) => (
                  <text key={t.text} x={pad.l + 6} y={t.y} fontSize="12" fill={t.color} paintOrder="stroke" stroke="#11161f" strokeWidth="3">{t.text}</text>
                ))}
              </g>
            );
          })()}
          <g>
            <line x1={pad.l} x2={pad.l + plotW} y1={y(report.price)} y2={y(report.price)} stroke="#e7eaf0" strokeWidth="0.75" strokeDasharray="1 3" />
            <rect x={width - pad.r + 2} y={y(report.price) - 9} width={pad.r - 2} height="18" rx="3" fill="#2563eb" />
            <text x={width - 8} y={y(report.price) + 4} fontSize="12" fill="#ffffff" className="num" textAnchor="end">{fmtPrice(report.price)}</text>
          </g>
          {curT !== null && (
            <line x1={x(curT)} x2={x(curT)} y1={pad.t} y2={height - pad.b} stroke="#a3acbb" strokeWidth="1" strokeDasharray="2 2" />
          )}
        </svg>
      </div>
      <p className="chart-note">
        {hasRange ? "Daily candles" : isFxRef ? "Daily closing reference rates (no intraday range)" : "Daily closing prices. Open, high and low were absent from the imported file, so no candles are drawn"}{hasVolume ? " with volume" : ""}.
        {showScen ? " Dashed paths right of the divider are bull, base and bear scenarios from a volatility model, not predictions." : ""}
      </p>
    </div>
  );
}

export interface LevelInput { v: number; c: string; label: string; below: boolean }
/** Label line height in px at font size 12, plus a pixel of air. */
const LABEL_STEP = 15;

/**
 * Places key-level labels so none overlap: levels that format to the same price share
 * one label ("Support / resistance 100.00"), and distinct labels closer than one line
 * are pushed apart. Lines themselves stay at their exact prices.
 */
export function layoutLevelLabels(levels: LevelInput[], y: (p: number) => number): { text: string; color: string; y: number }[] {
  const groups = new Map<string, LevelInput[]>();
  levels.forEach((l) => {
    const k = fmtPrice(l.v);
    groups.set(k, [...(groups.get(k) ?? []), l]);
  });
  const labels = [...groups.entries()].map(([price, ls]) => {
    const names = ls.map((l, i) => (i ? l.label.toLowerCase() : l.label)).join(" / ");
    const below = ls.every((l) => l.below);
    const py = y(ls[0].v);
    return { text: `${names} ${price}`, color: ls.length > 1 ? "#e7eaf0" : ls[0].c, y: below ? py + LABEL_STEP : py - 5 };
  });
  labels.sort((a, b) => a.y - b.y);
  for (let i = 1; i < labels.length; i++) {
    if (labels[i].y < labels[i - 1].y + LABEL_STEP) labels[i].y = labels[i - 1].y + LABEL_STEP;
  }
  return labels;
}
