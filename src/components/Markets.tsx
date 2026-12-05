import { useEffect, useState } from "react";
import { CATALOG } from "../data/catalog";
import { binanceQuotes, yahooQuotes, type Quote } from "../data/markets";
import type { Asset } from "../data/types";
import { classKey } from "./Composer";

const WATCH = ["BTC", "ETH", "SOL", "NVDA", "AAPL", "SPY", "XAU/USD", "WTI"];
const rows = WATCH.map((s) => CATALOG.find((a) => a.symbol === s)!).filter(Boolean);

/** Key used to look a quote up: Binance symbol for crypto, Yahoo symbol for listed instruments. */
const quoteKey = (a: Asset) => (a.assetClass === "Crypto" ? `${a.symbol}USDT` : a.feedId ?? a.symbol);

export const fmtQuote = (v: number) =>
  v.toLocaleString("en-US", { minimumFractionDigits: v >= 1000 ? 0 : 2, maximumFractionDigits: v >= 1000 ? 0 : v >= 1 ? 2 : 6 });

export function Markets({ selected, onPick }: { selected: Asset | null; onPick: (a: Asset) => void }) {
  const [quotes, setQuotes] = useState<Record<string, Quote>>({});
  const [state, setState] = useState<"loading" | "ready">("loading");

  useEffect(() => {
    const ctrl = new AbortController();
    const crypto = rows.filter((a) => a.assetClass === "Crypto").map(quoteKey);
    const listed = rows.filter((a) => a.feed === "yahoo").map(quoteKey);
    Promise.all([
      binanceQuotes(crypto, ctrl.signal).catch(() => ({})),
      yahooQuotes(listed, ctrl.signal).catch(() => ({})),
    ]).then(([a, b]) => {
      if (ctrl.signal.aborted) return;
      setQuotes({ ...a, ...b });
      setState("ready");
    });
    return () => ctrl.abort();
  }, []);

  return (
    <section className="panel markets" id="markets" aria-labelledby="markets-title">
      <div className="panel-head">
        <h2 id="markets-title">Markets</h2>
        <p>Pick one to analyze</p>
      </div>
      <ul className="watch" aria-busy={state === "loading"}>
        {rows.map((a) => {
          const q = quotes[quoteKey(a)];
          const up = q ? q.changePct >= 0 : null;
          return (
            <li key={a.symbol}>
              <button type="button" className="watch-row" aria-pressed={selected?.symbol === a.symbol} onClick={() => onPick(a)}>
                <span className="watch-id">
                  <span className="watch-sym">{a.symbol}</span>
                  <span className={`class-chip class-${classKey(a)}`}>{a.assetClass}</span>
                </span>
                <span className="watch-px num">{q ? fmtQuote(q.last) : state === "loading" ? "Loading" : "n/a"}</span>
                <span className={`watch-chg num ${up === null ? "c-none" : up ? "c-bull" : "c-bear"}`}>
                  {q ? `${up ? "+" : "−"}${Math.abs(q.changePct).toFixed(2)}%` : ""}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="caption watch-note">Last price and daily change. Crypto from Binance in USDT, listed markets from Yahoo Finance, delayed.</p>
    </section>
  );
}
