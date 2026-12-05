import type { Candle, Horizon, MarketData } from "../data/types";
import {
  atr, bollinger, clamp, correlation, ema, fmtPct, fmtPrice, keyLevels, last, logReturns, macd, mean, obv,
  pivots, rollingVwap, rsi, slopePct, sma, stdev, volumeProfile,
} from "./indicators";

export type Stance = "Bullish" | "Neutral" | "Bearish" | "No data";

export interface AgentResult {
  id: string;
  name: string;
  /** The rule-based quantitative method behind the agent. */
  method: string;
  /** "quant" = rule-based scoring in the browser; "model" = an AI model reviewed it. */
  engine: "quant" | "model";
  /** What produced the shown score: a model id, or the quantitative method. */
  model: string;
  /** Set when this agent's model was called but failed, so the rule-based result stands in. */
  fallbackFrom?: string;
  score: number; // -100 bearish … +100 bullish
  confidence: number; // 0 … 100
  stance: Stance;
  summary: string;
  findings: string[];
  unavailable: string[];
}

export const AGENTS: { id: string; name: string; method: string; blurb: string }[] = [
  { id: "price", name: "Price action", method: "Market structure model", blurb: "Candlestick patterns, trend, breakouts and market structure" },
  { id: "volume", name: "Volume and participation", method: "Volume flow model", blurb: "VWAP, OBV, volume profile and accumulation" },
  { id: "technical", name: "Technical indicators", method: "Indicator ensemble", blurb: "Trend, momentum, volatility and key price levels" },
  { id: "patterns", name: "Chart patterns", method: "Pivot pattern recogniser", blurb: "Support, resistance and pattern recognition" },
  { id: "mtf", name: "Multi-timeframe", method: "Timeframe alignment model", blurb: "Short, medium and long term outlook" },
  { id: "context", name: "Market context", method: "Cross-asset model", blurb: "Correlation, relative strength and macro conditions" },
  { id: "fundamentals", name: "Fundamentals, news and catalysts", method: "Fundamentals reader", blurb: "Valuation, earnings, economic and geopolitical events" },
  { id: "sentiment", name: "Market sentiment", method: "Positioning model", blurb: "Social sentiment, options activity and positioning" },
  { id: "flow", name: "Order flow", method: "Order book model", blurb: "Liquidity, depth and buying or selling pressure" },
  { id: "risk", name: "Risk management", method: "Risk planner", blurb: "Entry zones, stops, targets, reward to risk and exits" },
];

export const stanceOf = (score: number, confidence: number): Stance =>
  confidence <= 0 ? "No data" : score > 15 ? "Bullish" : score < -15 ? "Bearish" : "Neutral";

const meta = (id: string) => AGENTS.find((a) => a.id === id)!;

function result(id: string, score: number, confidence: number, summary: string, findings: string[], unavailable: string[] = []): AgentResult {
  const m = meta(id);
  if (!Number.isFinite(score) || !Number.isFinite(confidence)) {
    // Never let a missing input turn into NaN downstream: abstain and say why.
    return {
      id, name: m.name, method: m.method, engine: "quant", model: m.method, score: 0, confidence: 0, stance: "No data", summary,
      findings, unavailable: [...unavailable, `${m.name} score could not be computed from the available history.`],
    };
  }
  const s = Math.round(clamp(score, -100, 100));
  const c = Math.round(clamp(confidence, 0, 100));
  return { id, name: m.name, method: m.method, engine: "quant", model: m.method, score: c === 0 ? 0 : s, confidence: c, stance: stanceOf(s, c), summary, findings, unavailable };
}

export interface Context {
  data: MarketData;
  horizon: Horizon;
  closes: number[];
  price: number;
  atr: number;
  hasVolume: boolean;
  hasRange: boolean; // open, high and low were observed (not reference rates or a close-only file)
  levels: ReturnType<typeof keyLevels>;
}

export function buildContext(data: MarketData, horizon: Horizon): Context {
  const closes = data.candles.map((b) => b.c);
  const price = last(closes);
  const a = last(atr(data.candles)) || price * 0.01;
  const hasVolume = data.candles.slice(-30).every((b) => b.v !== null && b.v > 0);
  const hasRange = data.rangeAvailable ?? !(data.asset.feed === "frankfurter" && data.mode === "live");
  return { data, horizon, closes, price, atr: a, hasVolume, hasRange, levels: keyLevels(data.candles, price, a) };
}

const lookback = (h: Horizon) => (h === "short" ? 20 : h === "medium" ? 50 : 120);

/* 1. Price action */
function priceAction(x: Context): AgentResult {
  const c = x.data.candles;
  const n = lookback(x.horizon);
  const piv = pivots(c.slice(-Math.max(n, 40)), 3);
  const highs = piv.filter((p) => p.kind === "high").slice(-3);
  const lows = piv.filter((p) => p.kind === "low").slice(-3);
  const f: string[] = [];
  let score = 0;
  const hh = highs.length >= 2 && last(highs).price > highs[highs.length - 2].price;
  const hl = lows.length >= 2 && last(lows).price > lows[lows.length - 2].price;
  const lh = highs.length >= 2 && last(highs).price < highs[highs.length - 2].price;
  const ll = lows.length >= 2 && last(lows).price < lows[lows.length - 2].price;
  if (hh && hl) { score += 40; f.push("Structure shows higher highs and higher lows, an uptrend."); }
  else if (lh && ll) { score -= 40; f.push("Structure shows lower highs and lower lows, a downtrend."); }
  else f.push("Swing highs and lows are mixed, so structure is ranging.");

  const prior = c.slice(-21, -1);
  const hi20 = Math.max(...prior.map((b) => b.h));
  const lo20 = Math.min(...prior.map((b) => b.l));
  if (x.price > hi20) { score += 30; f.push(`Close broke above the 20-day high of ${fmtPrice(hi20)}.`); }
  else if (x.price < lo20) { score -= 30; f.push(`Close broke below the 20-day low of ${fmtPrice(lo20)}.`); }
  else f.push(`Price trades inside its 20-day range of ${fmtPrice(lo20)} to ${fmtPrice(hi20)}.`);

  const unavailable: string[] = [];
  if (x.closes.length > n) {
    const ret = (x.price / x.closes[x.closes.length - 1 - n] - 1) * 100;
    score += clamp(ret * 1.5, -25, 25);
    f.push(`${n}-session change is ${fmtPct(ret)}.`);
  } else unavailable.push(`${n}-session return unavailable: needs ${n + 1} daily closes, the data has ${x.closes.length}.`);

  if (x.hasRange) {
    const [p2, p1, b] = c.slice(-3);
    const body = Math.abs(b.c - b.o);
    const range = b.h - b.l || 1e-12;
    if (b.c > b.o && p1.c < p1.o && b.c >= p1.o && b.o <= p1.c) { score += 12; f.push("Latest bar is a bullish engulfing candle."); }
    else if (b.c < b.o && p1.c > p1.o && b.o >= p1.c && b.c <= p1.o) { score -= 12; f.push("Latest bar is a bearish engulfing candle."); }
    else if (body / range < 0.1) f.push("Latest bar is a doji, a sign of indecision.");
    else if (Math.min(b.o, b.c) - b.l > 2 * body && p2.c > b.c) { score += 8; f.push("Latest bar is a hammer after a decline."); }
    else if (b.h - Math.max(b.o, b.c) > 2 * body && p2.c < b.c) { score -= 8; f.push("Latest bar is a shooting star after an advance."); }
  } else unavailable.push("Candlestick patterns were skipped: this data has closing prices only, with no observed open, high or low.");
  const conf = 45 + Math.min(piv.length, 10) * 3 + (x.hasRange ? 10 : 0);
  return result("price", score, conf, f[0], f, unavailable);
}

/* 2. Volume and participation */
function volume(x: Context): AgentResult {
  if (!x.hasVolume) {
    return result("volume", 0, 0, "No volume in this data source, so participation cannot be measured.", [],
      ["Volume, VWAP, OBV and volume profile need traded volume. The feed for this asset has none."]);
  }
  const c = x.data.candles;
  const f: string[] = [];
  let score = 0;
  const vwap = last(rollingVwap(c, 20));
  const dv = (x.price / vwap - 1) * 100;
  score += clamp(dv * 4, -30, 30);
  f.push(`Price is ${fmtPct(dv)} versus the 20-day VWAP of ${fmtPrice(vwap)}.`);
  const o = obv(c);
  const obvSlope = slopePct(o.slice(-20).map((v) => v - Math.min(...o.slice(-20)) + 1));
  const priceSlope = slopePct(x.closes.slice(-20));
  if (obvSlope > 0.005) { score += 25; f.push("On-balance volume is rising over 20 days, a sign of accumulation."); }
  else if (obvSlope < -0.005) { score -= 25; f.push("On-balance volume is falling over 20 days, a sign of distribution."); }
  else f.push("On-balance volume is flat over 20 days.");
  if (Math.sign(obvSlope) !== Math.sign(priceSlope) && Math.abs(obvSlope) > 0.005) f.push("Volume trend diverges from the price trend.");
  const recent = c.slice(-20);
  // Without observed opens, a session is "up" when it closed above the prior close.
  const base = c.length - recent.length;
  const isUp = (b: Candle, i: number) => (x.hasRange ? b.c >= b.o : b.c >= (c[base + i - 1]?.c ?? b.c));
  const up = recent.filter(isUp).reduce((s, b) => s + (b.v ?? 0), 0);
  const down = recent.filter((b, i) => !isUp(b, i)).reduce((s, b) => s + (b.v ?? 0), 0);
  const ratio = up / (down || 1);
  score += clamp((ratio - 1) * 30, -25, 25);
  f.push(`Up-day volume is ${ratio.toFixed(2)} times down-day volume over 20 sessions.`);
  const vp = volumeProfile(c.slice(-lookback(x.horizon) * 2));
  f.push(`Volume profile point of control sits at ${fmtPrice(vp.poc)}; price is ${x.price > vp.poc ? "above" : "below"} it.`);
  score += x.price > vp.poc ? 10 : -10;
  const v20 = mean(recent.map((b) => b.v ?? 0));
  const v60 = mean(c.slice(-60).map((b) => b.v ?? 0));
  f.push(`20-day average volume is ${fmtPct((v20 / v60 - 1) * 100, 0)} versus the 60-day average.`);
  return result("volume", score, 60 + clamp(Math.abs(obvSlope) * 2000, 0, 20), f[1], f);
}

/* 3. Technical indicators */
function technical(x: Context): AgentResult {
  const f: string[] = [];
  let score = 0;
  const cl = x.closes;
  const [fastN, slowN] = x.horizon === "short" ? [9, 21] : x.horizon === "medium" ? [20, 50] : [50, 200];
  const fast = last(x.horizon === "short" ? ema(cl, fastN) : sma(cl, fastN));
  const slow = last(x.horizon === "short" ? ema(cl, slowN) : sma(cl, slowN));
  const unavailable: string[] = [];
  if (Number.isFinite(slow)) {
    if (x.price > fast && fast > slow) { score += 35; f.push(`Moving averages are stacked bullish: price above ${fastN} above ${slowN}.`); }
    else if (x.price < fast && fast < slow) { score -= 35; f.push(`Moving averages are stacked bearish: price below ${fastN} below ${slowN}.`); }
    else f.push(`Moving averages are mixed: ${fastN}-period at ${fmtPrice(fast)}, ${slowN}-period at ${fmtPrice(slow)}.`);
  } else unavailable.push(`Not enough history for the ${slowN}-period average.`);
  const r = last(rsi(cl));
  if (r > 70) { score -= 10; f.push(`RSI(14) is ${r.toFixed(0)}, overbought.`); }
  else if (r < 30) { score += 10; f.push(`RSI(14) is ${r.toFixed(0)}, oversold.`); }
  else { score += (r - 50) * 0.8; f.push(`RSI(14) is ${r.toFixed(0)}.`); }
  const m = macd(cl);
  const h = last(m.hist);
  const hPrev = m.hist[m.hist.length - 4];
  score += h > 0 ? 15 : -15;
  f.push(`MACD histogram is ${h > 0 ? "positive" : "negative"} and ${Math.abs(h) > Math.abs(hPrev) ? "expanding" : "contracting"}.`);
  const bb = bollinger(cl);
  const pctB = (x.price - last(bb.lower)) / (last(bb.upper) - last(bb.lower));
  const widths = bb.upper.map((u, i) => (u - bb.lower[i]) / bb.mid[i]).filter(Number.isFinite);
  const wNow = last(widths);
  const wRank = widths.slice(-120).filter((w) => w < wNow).length / Math.min(120, widths.length);
  f.push(`Bollinger %B is ${pctB.toFixed(2)}; band width ranks in the ${Math.round(wRank * 100)}th percentile of 120 days.`);
  if (wRank < 0.15) f.push("Bands are in a squeeze, which often precedes a volatility expansion.");
  const atrPct = (x.atr / x.price) * 100;
  f.push(`ATR(14) is ${fmtPrice(x.atr)}, ${atrPct.toFixed(2)}% of price.`);
  return result("technical", score, 70, f[0], f, unavailable);
}

/* 4. Chart patterns */
function patterns(x: Context): AgentResult {
  const c = x.data.candles.slice(-120);
  const piv = pivots(c, 4);
  const highs = piv.filter((p) => p.kind === "high");
  const lows = piv.filter((p) => p.kind === "low");
  const f: string[] = [];
  let score = 0;
  const { support, resistance } = x.levels;
  const dS = (x.price / support.price - 1) * 100;
  const dR = (resistance.price / x.price - 1) * 100;
  f.push(`Nearest support ${fmtPrice(support.price)} (${support.touches} touches, ${dS.toFixed(1)}% below). Nearest resistance ${fmtPrice(resistance.price)} (${resistance.touches} touches, ${dR.toFixed(1)}% above).`);
  score += clamp((dR - dS) * 3, -25, 25);
  const tol = x.atr * 0.8;
  const h2 = highs.slice(-2);
  const l2 = lows.slice(-2);
  if (h2.length === 2 && Math.abs(h2[0].price - h2[1].price) < tol && x.price < Math.min(h2[0].price, h2[1].price) - tol) {
    score -= 30; f.push(`Possible double top near ${fmtPrice(h2[1].price)}.`);
  } else if (l2.length === 2 && Math.abs(l2[0].price - l2[1].price) < tol && x.price > Math.max(l2[0].price, l2[1].price) + tol) {
    score += 30; f.push(`Possible double bottom near ${fmtPrice(l2[1].price)}.`);
  }
  if (highs.length >= 3 && lows.length >= 3) {
    const hs = slopePct(highs.slice(-3).map((p) => p.price));
    const ls = slopePct(lows.slice(-3).map((p) => p.price));
    if (Math.abs(hs) < 0.01 && ls > 0.01) { score += 20; f.push("Flat highs with rising lows: an ascending triangle."); }
    else if (Math.abs(ls) < 0.01 && hs < -0.01) { score -= 20; f.push("Flat lows with falling highs: a descending triangle."); }
    else if (hs < -0.01 && ls > 0.01) f.push("Converging highs and lows: a symmetrical triangle, direction undecided.");
    else if (hs > 0.01 && ls > 0.01) { score += 15; f.push("Rising highs and lows form an ascending channel."); }
    else if (hs < -0.01 && ls < -0.01) { score -= 15; f.push("Falling highs and lows form a descending channel."); }
  }
  if (f.length === 1) f.push("No classical pattern is clear in the last 120 bars.");
  return result("patterns", score, 40 + Math.min(piv.length, 12) * 3, f[1] ?? f[0], f);
}

/* 5. Multi-timeframe */
function multiTimeframe(x: Context): AgentResult {
  const cl = x.closes;
  const frames = [
    { label: "Short term (10 days)", n: 10 },
    { label: "Medium term (50 days)", n: 50 },
    { label: "Long term (200 days)", n: 200 },
  ];
  const f: string[] = [];
  const scores: number[] = [];
  const unavailable: string[] = [];
  frames.forEach(({ label, n }) => {
    if (cl.length < n + 1) { unavailable.push(`${label}: not enough history.`); return; }
    const s = slopePct(cl.slice(-n)) * n * 100; // % move implied by trend line over the window
    const sc = clamp(s * 3, -100, 100);
    scores.push(sc);
    f.push(`${label}: trend line ${s >= 0 ? "rising" : "falling"} ${Math.abs(s).toFixed(1)}% over the window.`);
  });
  const w = x.horizon === "short" ? [0.5, 0.35, 0.15] : x.horizon === "medium" ? [0.25, 0.45, 0.3] : [0.1, 0.35, 0.55];
  const score = scores.reduce((s, v, i) => s + v * w[i], 0) / w.slice(0, scores.length).reduce((a, b) => a + b, 0);
  const aligned = scores.every((s) => Math.sign(s) === Math.sign(scores[0]));
  f.unshift(aligned ? "All timeframes point the same way." : "Timeframes disagree, so conviction is lower.");
  return result("mtf", score, (aligned ? 75 : 50) - unavailable.length * 15, f[0], f, unavailable);
}

/**
 * Index of the first bar inside the 365 calendar days ending at the latest bar, and
 * whether the data actually reaches back that far (a week of slack for holidays).
 * Full-year statistics are labelled as such only when `covered` is true.
 */
export function yearWindow(candles: Candle[]): { from: number; covered: boolean; days: number } {
  const end = last(candles).t;
  const start = end - 365 * 86400;
  const from = Math.max(0, candles.findIndex((k) => k.t >= start));
  return { from, covered: candles[0].t <= start + 7 * 86400, days: Math.round((end - candles[0].t) / 86400) };
}

/* 6. Market context */
function marketContext(x: Context): AgentResult {
  const f: string[] = [];
  const unavailable = ["Macroeconomic series (rates, inflation, PMI) are not connected in this build."];
  const r = logReturns(x.closes);
  const vol20 = stdev(r.slice(-20)) * Math.sqrt(365) * 100;
  const yr = yearWindow(x.data.candles);
  // Returns are between consecutive closes, so the year window starts one return later.
  const longR = yr.covered ? r.slice(Math.max(0, yr.from - 1)) : r;
  const vol250 = stdev(longR) * Math.sqrt(365) * 100;
  let score = 0;
  f.push(yr.covered
    ? `Annualised volatility is ${vol20.toFixed(0)}% over 20 days versus ${vol250.toFixed(0)}% over the past year (${longR.length} daily returns).`
    : `Annualised volatility is ${vol20.toFixed(0)}% over 20 days versus ${vol250.toFixed(0)}% across all ${longR.length} available daily returns (${yr.days} days).`);
  if (!yr.covered) unavailable.push(`Full-year history unavailable: the data spans ${yr.days} days, so volatility is compared with the available ${longR.length} returns, not a year.`);
  if (vol20 > vol250 * 1.3) { score -= 10; f.push("Volatility regime is elevated, which usually lowers the reliability of trend signals."); }
  const b = x.data.benchmark;
  let conf = 30;
  if (b) {
    const map = new Map(b.candles.map((k) => [k.t, k.c]));
    const pairs = x.data.candles.filter((k) => map.has(k.t)).map((k) => [k.c, map.get(k.t)!] as const);
    const a = pairs.map((p) => p[0]);
    const bb = pairs.map((p) => p[1]);
    const n = lookback(x.horizon);
    if (pairs.length > n + 1) {
      const rel = ((last(a) / a[a.length - 1 - n]) / (last(bb) / bb[bb.length - 1 - n]) - 1) * 100;
      score += clamp(rel * 2, -40, 40);
      f.push(`Relative strength versus ${b.symbol} over ${n} days: ${fmtPct(rel)}.`);
      const corr = correlation(logReturns(a).slice(-60), logReturns(bb).slice(-60));
      f.push(`60-day return correlation with ${b.symbol} is ${corr.toFixed(2)}.`);
      const bTrend = slopePct(bb.slice(-50));
      score += bTrend > 0 ? 10 : -10;
      f.push(`${b.symbol} itself is trending ${bTrend > 0 ? "up" : "down"} over 50 days.`);
      conf = 60;
    }
  } else unavailable.push("No benchmark series for relative strength and correlation.");
  return result("context", score, conf, f[1] ?? f[0], f, unavailable);
}

/* 7. Fundamentals, news and catalysts */
function fundamentals(x: Context): AgentResult {
  const cls = x.data.asset.assetClass;
  const need =
    cls === "Crypto" ? "On-chain activity, token supply schedules and project news"
    : cls === "Forex" ? "Rate differentials, central bank calendars and economic releases"
    : cls === "Commodity" ? "Inventories, supply reports and producer news"
    : "Valuation multiples, earnings, guidance and company news";
  return result("fundamentals", 0, 0,
    "No fundamentals or news feed is connected, so this agent abstains rather than guess.", [],
    [`${need} are unavailable in this static build.`, "Geopolitical and economic event coverage needs a licensed news or calendar feed."]);
}

/* 8. Sentiment */
function sentiment(x: Context): AgentResult {
  const cl = x.closes;
  const yr = yearWindow(x.data.candles);
  const rangeCl = yr.covered ? cl.slice(yr.from) : cl;
  const hi = Math.max(...rangeCl);
  const lo = Math.min(...rangeCl);
  // A range with no width says nothing about position: treat it as the midpoint.
  const pos = hi > lo ? (x.price - lo) / (hi - lo) : 0.5;
  const r = last(rsi(cl));
  // Unchanged closes are neither up nor down, so they never extend a streak.
  const lastSign = Math.sign(cl[cl.length - 1] - cl[cl.length - 2]);
  let streak = 0;
  for (let i = cl.length - 1; lastSign !== 0 && i > 0 && Math.sign(cl[i] - cl[i - 1]) === lastSign; i--) streak++;
  const dir = lastSign > 0 ? "up" : "down";
  const score = (pos - 0.5) * 80 + (r - 50) * 0.6;
  const f = [
    yr.covered
      ? `Price sits at ${Math.round(pos * 100)}% of its 52-week range (${fmtPrice(lo)} to ${fmtPrice(hi)}).`
      : `Price sits at ${Math.round(pos * 100)}% of the range across ${rangeCl.length} ${x.data.mode === "csv" ? "imported" : "available"} closes (${fmtPrice(lo)} to ${fmtPrice(hi)}).`,
    lastSign === 0 ? "The latest close was unchanged from the one before." : `${streak} consecutive ${dir} ${streak === 1 ? "close" : "closes"}.`,
    r > 75 || r < 25 ? `RSI at ${r.toFixed(0)} suggests crowded ${r > 75 ? "long" : "short"} positioning.` : `RSI at ${r.toFixed(0)} does not suggest crowding.`,
  ];
  return result("sentiment", score, 25,
    "Only a price-based proxy is available; social, options and institutional data are not connected.", f,
    [
      "Social media sentiment feed", "Options flow, put/call ratio and implied volatility", "Institutional positioning (13F, COT reports)",
      ...(yr.covered ? [] : [`Full-year history unavailable: the data spans ${yr.days} days, so no 52-week range is shown.`]),
    ]);
}

/* 9. Order flow */
function orderFlow(x: Context): AgentResult {
  const f: string[] = [];
  const unavailable: string[] = [];
  let score = 0;
  let conf = 0;
  const book = x.data.book;
  if (book) {
    const imb = (book.bidDepth - book.askDepth) / (book.bidDepth + book.askDepth || 1);
    score += imb * 80;
    conf += 35;
    f.push(`Order book within 1% of mid: bids ${Math.round(book.bidDepth).toLocaleString("en-US")} versus asks ${Math.round(book.askDepth).toLocaleString("en-US")} (quote currency), imbalance ${fmtPct(imb * 100, 0)}.`);
    f.push(`Spread is ${book.spreadPct.toFixed(3)}% at a mid of ${fmtPrice(book.mid)}, snapshot ${new Date(book.fetchedAt).toISOString().slice(11, 19)} UTC.`);
  } else unavailable.push("Level 2 order book depth is not available for this source.");
  if (x.hasRange) {
    const clv = mean(x.data.candles.slice(-10).map((b) => ((b.c - b.l) - (b.h - b.c)) / ((b.h - b.l) || 1)));
    score += clv * 40;
    conf += 25;
    f.push(`Closes landed ${clv > 0 ? "in the upper" : "in the lower"} part of daily ranges over 10 sessions (close location ${clv.toFixed(2)}), ${clv > 0 ? "buying" : "selling"} pressure.`);
  } else unavailable.push("Close-location pressure was skipped: daily highs and lows were not observed in this data.");
  unavailable.push("Tick-level trades and footprint data are not connected.");
  if (conf === 0) return result("flow", 0, 0, "No order book or intraday range data for this asset.", [], unavailable);
  return result("flow", score, conf, f[0], f, unavailable);
}

/* 10. Risk management */
function riskAgent(x: Context): AgentResult {
  const { support, resistance } = x.levels;
  const up = resistance.price - x.price;
  const down = x.price - (support.price - 0.5 * x.atr);
  const rr = up / (down || 1e-12);
  const score = clamp((rr - 1) * 30, -50, 50);
  const f = [
    `Upside to resistance ${fmtPrice(resistance.price)} is ${((up / x.price) * 100).toFixed(1)}%; downside to a stop below support ${fmtPrice(support.price - 0.5 * x.atr)} is ${((down / x.price) * 100).toFixed(1)}%.`,
    `Reward to risk for a long from here is ${rr.toFixed(2)} to 1.`,
    `A 1% account risk at this stop distance means a position of ${(1 / (down / x.price)).toFixed(1)}% of the account.`,
  ];
  return result("risk", score, 60, f[1], f);
}

export function runAgent(id: string, x: Context): AgentResult {
  switch (id) {
    case "price": return priceAction(x);
    case "volume": return volume(x);
    case "technical": return technical(x);
    case "patterns": return patterns(x);
    case "mtf": return multiTimeframe(x);
    case "context": return marketContext(x);
    case "fundamentals": return fundamentals(x);
    case "sentiment": return sentiment(x);
    case "flow": return orderFlow(x);
    default: return riskAgent(x);
  }
}

export type { Candle };
