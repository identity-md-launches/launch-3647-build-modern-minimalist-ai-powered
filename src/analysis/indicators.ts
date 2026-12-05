import type { Candle } from "../data/types";

export const last = <T,>(a: T[]): T => a[a.length - 1];
export const mean = (a: number[]) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : NaN);
export const stdev = (a: number[]) => {
  const m = mean(a);
  return Math.sqrt(mean(a.map((x) => (x - m) ** 2)));
};
export const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** Simple moving average; NaN until the window is full. */
export function sma(values: number[], n: number): number[] {
  const out: number[] = [];
  let sum = 0;
  values.forEach((v, i) => {
    sum += v;
    if (i >= n) sum -= values[i - n];
    out.push(i >= n - 1 ? sum / n : NaN);
  });
  return out;
}

export function ema(values: number[], n: number): number[] {
  const k = 2 / (n + 1);
  const out: number[] = [];
  let prev = NaN;
  values.forEach((v, i) => {
    if (i < n - 1) return out.push(NaN);
    if (i === n - 1) prev = mean(values.slice(0, n));
    else prev = v * k + prev * (1 - k);
    out.push(prev);
  });
  return out;
}

/** A window with neither gains nor losses is neutral (50), not oversold. */
const rsiOf = (gain: number, loss: number) => (gain === 0 && loss === 0 ? 50 : 100 - 100 / (1 + gain / (loss || 1e-12)));

export function rsi(closes: number[], n = 14): number[] {
  const out: number[] = [NaN];
  let gain = 0;
  let loss = 0;
  for (let i = 1; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    const g = Math.max(d, 0);
    const l = Math.max(-d, 0);
    if (i <= n) {
      gain += g / n;
      loss += l / n;
      out.push(i === n ? rsiOf(gain, loss) : NaN);
    } else {
      gain = (gain * (n - 1) + g) / n;
      loss = (loss * (n - 1) + l) / n;
      out.push(rsiOf(gain, loss));
    }
  }
  return out;
}

export function macd(closes: number[]) {
  const f = ema(closes, 12);
  const s = ema(closes, 26);
  const line = closes.map((_, i) => f[i] - s[i]);
  const firstValid = line.findIndex((x) => Number.isFinite(x));
  const sigPart = ema(line.slice(firstValid), 9);
  const signal = line.map((_, i) => (i < firstValid ? NaN : sigPart[i - firstValid]));
  return { line, signal, hist: line.map((x, i) => x - signal[i]) };
}

export function atr(c: Candle[], n = 14): number[] {
  const tr = c.map((b, i) => (i === 0 ? b.h - b.l : Math.max(b.h - b.l, Math.abs(b.h - c[i - 1].c), Math.abs(b.l - c[i - 1].c))));
  const out: number[] = [];
  let prev = NaN;
  tr.forEach((v, i) => {
    if (i < n - 1) return out.push(NaN);
    prev = i === n - 1 ? mean(tr.slice(0, n)) : (prev * (n - 1) + v) / n;
    out.push(prev);
  });
  return out;
}

export function bollinger(closes: number[], n = 20, k = 2) {
  const mid = sma(closes, n);
  const upper: number[] = [];
  const lower: number[] = [];
  closes.forEach((_, i) => {
    if (i < n - 1) {
      upper.push(NaN);
      lower.push(NaN);
      return;
    }
    const sd = stdev(closes.slice(i - n + 1, i + 1));
    upper.push(mid[i] + k * sd);
    lower.push(mid[i] - k * sd);
  });
  return { mid, upper, lower };
}

/** Rolling VWAP over n bars using typical price. */
export function rollingVwap(c: Candle[], n = 20): number[] {
  return c.map((_, i) => {
    if (i < n - 1) return NaN;
    let pv = 0;
    let vv = 0;
    for (let j = i - n + 1; j <= i; j++) {
      const v = c[j].v ?? 0;
      pv += ((c[j].h + c[j].l + c[j].c) / 3) * v;
      vv += v;
    }
    return vv > 0 ? pv / vv : NaN;
  });
}

export function obv(c: Candle[]): number[] {
  const out: number[] = [0];
  for (let i = 1; i < c.length; i++) {
    const v = c[i].v ?? 0;
    const d = Math.sign(c[i].c - c[i - 1].c);
    out.push(out[i - 1] + d * v);
  }
  return out;
}

/** Least-squares slope of y against index, as a fraction of the mean per bar. */
export function slopePct(values: number[]): number {
  const n = values.length;
  if (n < 2) return 0;
  const xm = (n - 1) / 2;
  const ym = mean(values);
  let num = 0;
  let den = 0;
  values.forEach((y, x) => {
    num += (x - xm) * (y - ym);
    den += (x - xm) ** 2;
  });
  return num / den / Math.abs(ym || 1);
}

export function logReturns(closes: number[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < closes.length; i++) out.push(Math.log(closes[i] / closes[i - 1]));
  return out;
}

export function correlation(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  const x = a.slice(-n);
  const y = b.slice(-n);
  const mx = mean(x);
  const my = mean(y);
  let sxy = 0;
  let sx = 0;
  let sy = 0;
  for (let i = 0; i < n; i++) {
    sxy += (x[i] - mx) * (y[i] - my);
    sx += (x[i] - mx) ** 2;
    sy += (y[i] - my) ** 2;
  }
  return sxy / Math.sqrt(sx * sy || 1);
}

export interface Pivot { i: number; price: number; kind: "high" | "low" }

/** Swing highs and lows: a bar that is the extreme of the w bars on each side. */
export function pivots(c: Candle[], w = 3): Pivot[] {
  const out: Pivot[] = [];
  for (let i = w; i < c.length - w; i++) {
    let hi = true;
    let lo = true;
    for (let j = i - w; j <= i + w; j++) {
      if (j === i) continue;
      if (c[j].h >= c[i].h) hi = false;
      if (c[j].l <= c[i].l) lo = false;
    }
    if (hi) out.push({ i, price: c[i].h, kind: "high" });
    if (lo) out.push({ i, price: c[i].l, kind: "low" });
  }
  return out;
}

/** Cluster pivot prices into levels; returns nearest support below and resistance above price. */
export function keyLevels(c: Candle[], price: number, atrValue: number) {
  const ps = pivots(c.slice(-180), 3).map((p) => p.price);
  const tol = Math.max(atrValue * 0.6, price * 0.004);
  const clusters: { price: number; touches: number }[] = [];
  ps.sort((a, b) => a - b).forEach((p) => {
    const cl = clusters.find((k) => Math.abs(k.price - p) <= tol);
    if (cl) {
      cl.price = (cl.price * cl.touches + p) / (cl.touches + 1);
      cl.touches++;
    } else clusters.push({ price: p, touches: 1 });
  });
  const below = clusters.filter((k) => k.price < price - tol * 0.25).sort((a, b) => b.price - a.price);
  const above = clusters.filter((k) => k.price > price + tol * 0.25).sort((a, b) => a.price - b.price);
  const recent = c.slice(-60);
  const support = below[0] ?? { price: Math.min(...recent.map((b) => b.l)), touches: 1 };
  const resistance = above[0] ?? { price: Math.max(...recent.map((b) => b.h)), touches: 1 };
  return {
    support,
    resistance,
    supports: below.slice(0, 3),
    resistances: above.slice(0, 3),
  };
}

/** Volume-by-price histogram; returns the point of control. */
export function volumeProfile(c: Candle[], bins = 24) {
  const lo = Math.min(...c.map((b) => b.l));
  const hi = Math.max(...c.map((b) => b.h));
  const step = (hi - lo) / bins || 1;
  const vol = new Array(bins).fill(0) as number[];
  c.forEach((b) => {
    const tp = (b.h + b.l + b.c) / 3;
    const k = clamp(Math.floor((tp - lo) / step), 0, bins - 1);
    vol[k] += b.v ?? 0;
  });
  const k = vol.indexOf(Math.max(...vol));
  return { poc: lo + step * (k + 0.5), lo, hi, bins: vol };
}

export function fmtPrice(p: number): string {
  if (!Number.isFinite(p)) return "n/a";
  const a = Math.abs(p);
  const d = a >= 1000 ? 2 : a >= 10 ? 2 : a >= 1 ? 4 : a >= 0.01 ? 5 : 8;
  return p.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
}
export const fmtPct = (x: number, d = 1) => `${x >= 0 ? "+" : "−"}${Math.abs(x).toFixed(d)}%`;
