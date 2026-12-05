// Draws public/og-image.png (1200x630) in the light theme with no dependencies:
// white card, brand mark, a candlestick run in the bull and bear tokens, and a scenario band.
// Run: node scripts/og-image.mjs
import fs from "node:fs";
import zlib from "node:zlib";

const W = 1200, H = 630;
const px = Buffer.alloc(W * H * 3);
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const rect = (x, y, w, h, color, r = 0) => {
  const [R, G, B] = hex(color);
  for (let j = Math.max(0, y); j < Math.min(H, y + h); j++)
    for (let i = Math.max(0, x); i < Math.min(W, x + w); i++) {
      if (r) {
        const cx = i < x + r ? x + r : i >= x + w - r ? x + w - r - 1 : i;
        const cy = j < y + r ? y + r : j >= y + h - r ? y + h - r - 1 : j;
        if ((i - cx) ** 2 + (j - cy) ** 2 > r * r) continue;
      }
      const o = (j * W + i) * 3; px[o] = R; px[o + 1] = G; px[o + 2] = B;
    }
};
const line = (x0, y0, x1, y1, color, t = 3) => {
  const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0));
  for (let k = 0; k <= n; k++) rect(Math.round(x0 + ((x1 - x0) * k) / n - t / 2), Math.round(y0 + ((y1 - y0) * k) / n - t / 2), t, t, color);
};

rect(0, 0, W, H, "#f6f8fb");
rect(60, 60, W - 120, H - 120, "#e2e8f0", 28);
rect(62, 62, W - 124, H - 124, "#ffffff", 26);
// Brand mark
rect(110, 110, 96, 96, "#1d4ed8", 24);
line(131, 173, 149, 155, "#ffffff", 8); line(149, 155, 161, 167, "#ffffff", 8); line(161, 167, 185, 140, "#ffffff", 8);
rect(178, 132, 15, 15, "#ffffff", 7);
// Asset-class chips
[["#f3eeff", "#6d28d9"], ["#e3f5f7", "#0e6f86"], ["#eceffd", "#4338ca"], ["#fbecf8", "#9d1aa8"], ["#eff5e1", "#4a7310"]].forEach(([bg, fg], i) => {
  rect(240 + i * 120, 136, 104, 44, bg, 22); rect(262 + i * 120, 152, 60, 12, fg, 6);
});
// Grid
for (let g = 0; g < 5; g++) rect(110, 260 + g * 60, 980, 2, "#eef2f7");
// Candles
let p = 470; let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
for (let i = 0; i < 30; i++) {
  const o = p, c = p - 4 - (rnd() - 0.42) * 34; const hi = Math.min(o, c) - rnd() * 14, lo = Math.max(o, c) + rnd() * 14;
  const up = c < o; const col = up ? "#059669" : "#dc2626"; const x = 120 + i * 24;
  rect(x + 7, Math.round(hi), 3, Math.round(lo - hi), col);
  rect(x, Math.round(Math.min(o, c)), 17, Math.max(3, Math.round(Math.abs(c - o))), col, 2);
  p = c;
}
// Scenario paths
const sx = 840, sy = p;
for (let k = 0; k < 230; k += 1) { const a = sy - k * 0.55, b = sy + k * 0.25; rect(sx + k, Math.round(a), 1, Math.max(1, Math.round(b - a)), "#eef3ff"); }
line(sx, sy, 1070, sy - 126, "#047857", 4); line(sx, sy, 1070, sy - 40, "#334155", 4); line(sx, sy, 1070, sy + 58, "#c4231c", 4);

const raw = Buffer.alloc((W * 3 + 1) * H);
for (let j = 0; j < H; j++) { raw[j * (W * 3 + 1)] = 0; px.copy(raw, j * (W * 3 + 1) + 1, j * W * 3, (j + 1) * W * 3); }
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const v of b) c = crcTable[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 2;
fs.writeFileSync(new URL("../public/og-image.png", import.meta.url), Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]));
console.log("wrote public/og-image.png");
