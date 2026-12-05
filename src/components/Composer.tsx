import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { CATALOG, customAsset, pairParts, searchCatalog } from "../data/catalog";
import { resolveCoinbasePair, type PairLookup } from "../data/providers";
import { searchMarkets } from "../data/markets";
import { HORIZONS, type Asset, type Horizon } from "../data/types";
import { REPORT_PRICE_USD, checkoutConnected, formatPrice } from "../config";


/** A typed pair (BTC/EUR, ETH-BTC) that is not a catalogue symbol or forex pair is checked against Coinbase. */
function needsPairLookup(q: string) {
  return !!pairParts(q) && customAsset(q)?.assetClass !== "Forex" && !CATALOG.some((a) => a.symbol === q);
}

const PENDING_MSG = "Checking Coinbase for this pair… Continue once the check finishes.";

export const feedLabel = (a: Asset) => (a.feed === "none" ? "CSV or demo" : "Live data");

/** CSS modifier for an asset-class chip; each class has its own hue (see DESIGN.md). */
export const classKey = (a: Asset) => a.assetClass.toLowerCase();

interface Props {
  asset: Asset | null;
  horizon: Horizon;
  onAsset: (a: Asset | null) => void;
  onHorizon: (h: Horizon) => void;
  onContinue: () => void;
  /** Bumped by the watchlist to put a picked asset into the field. */
  pickNonce?: number;
}

export function Composer({ asset, horizon, onAsset, onHorizon, onContinue, pickNonce = 0 }: Props) {
  const id = useId();
  const [query, setQuery] = useState(asset?.symbol ?? "");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [error, setError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  // A typed pair such as BTC/EUR or ETH-BTC is looked up in the Coinbase product
  // catalog. The custom (CSV or demo) route is offered only once Coinbase says the
  // product is unavailable, or explicitly after a failed lookup.
  const [resolved, setResolved] = useState<{ q: string; result: PairLookup } | null>(null);
  const [retry, setRetry] = useState(0);
  const q = query.trim().toUpperCase();
  const needsLookup = needsPairLookup(q);
  // Remote search across Binance, Yahoo Finance and CoinGecko, for anything the built-in list misses.
  const [remote, setRemote] = useState<{ q: string; items: Asset[] } | null>(null);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    if (pickNonce && asset) setQuery(asset.symbol);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pickNonce]);

  useEffect(() => {
    const term = query.trim();
    if (term.length < 2 || (asset && asset.symbol.toLowerCase() === term.toLowerCase())) { setSearching(false); return; }
    const ctrl = new AbortController();
    setSearching(true);
    const timer = setTimeout(() => {
      searchMarkets(term, ctrl.signal).then((items) => {
        if (!ctrl.signal.aborted) { setRemote({ q: term, items }); setSearching(false); }
      }).catch(() => { if (!ctrl.signal.aborted) setSearching(false); });
    }, 300);
    return () => { clearTimeout(timer); ctrl.abort(); };
  }, [query, asset]);

  useEffect(() => {
    if (!needsPairLookup(q)) return;
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      resolveCoinbasePair(q, ctrl.signal).then((result) => {
        if (!ctrl.signal.aborted) setResolved({ q, result });
      });
    }, 200);
    return () => { clearTimeout(timer); ctrl.abort(); };
  }, [q, retry]);

  // Derived synchronously, so no render between a keystroke and the lookup can treat the pair as unresolved.
  const lookup: PairLookup | "pending" | null = !needsLookup ? null : resolved && resolved.q === q ? resolved.result : "pending";
  const pending = lookup === "pending";
  const pairAsset = lookup && lookup !== "pending" && lookup.status === "found" ? lookup.asset : null;
  const lookupError = lookup && lookup !== "pending" && lookup.status === "error" ? lookup.message : "";

  // The "still checking" message clears itself once Coinbase answers.
  useEffect(() => { if (!pending) setError((e) => (e === PENDING_MSG ? "" : e)); }, [pending]);

  const remoteItems = remote && remote.q === query.trim() ? remote.items : [];
  const options = useMemo(() => {
    const local = searchCatalog(query);
    const seen = new Set(local.map((a) => a.symbol));
    const found = [...local, ...remoteItems.filter((a) => !seen.has(a.symbol) && (seen.add(a.symbol), true))].slice(0, 14);
    const exact = found.some((a) => a.symbol.toLowerCase() === query.trim().toLowerCase());
    if (pairAsset) return [pairAsset, ...found.filter((a) => a.symbol !== pairAsset.symbol)];
    if (pending) return found;
    const custom = query.trim() && !exact ? customAsset(query) : null;
    return custom ? [...found, custom] : found;
  }, [query, pairAsset, pending, remoteItems]);

  // Keep the keyboard-highlighted option visible inside the scrolling list.
  useEffect(() => {
    if (!open) return;
    const el = document.getElementById(`${id}-opt-${active}`) as (HTMLElement & { scrollIntoView?: (o: ScrollIntoViewOptions) => void }) | null;
    el?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [active, open, id]);

  const choose = (a: Asset) => {
    onAsset(a);
    setQuery(a.symbol);
    setOpen(false);
    setError("");
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open) setOpen(true);
      else setActive((i) => Math.min(options.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter" && showList && options[active]) {
      e.preventDefault();
      choose(options[active]);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    let picked = asset && asset.symbol.toLowerCase() === query.trim().toLowerCase() ? asset : null;
    if (!picked && pending) {
      // Never fall back to CSV for a pair Coinbase has not answered for yet.
      setError(PENDING_MSG);
      return;
    }
    if (!picked && query.trim()) {
      picked = CATALOG.find((a) => a.symbol.toLowerCase() === query.trim().toLowerCase()) ?? pairAsset ?? customAsset(query);
      if (picked) onAsset(picked);
    }
    if (!picked) {
      setError("Choose an asset from the list or type a ticker such as AAPL or BTC.");
      inputRef.current?.focus();
      return;
    }
    onContinue();
  };

  const listId = `${id}-list`;
  // Suggestions appear only once something is typed, so an empty field never covers the main button.
  const showList = open && query.trim() !== "" && options.length > 0;
  return (
    <form className="panel composer" onSubmit={submit} noValidate aria-label="Start an analysis">
      <div className="field">
        <label className="field-label" htmlFor={`${id}-q`}>Asset</label>
        <div className="combo">
          <svg className="combo-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
            <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
          </svg>
          <input
            ref={inputRef}
            id={`${id}-q`}
            className="combo-input"
            type="text"
            role="combobox"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            placeholder="AAPL, Toyota, PEPE, EUR/USD, gold…"
            aria-expanded={showList}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={showList && options[active] ? `${id}-opt-${active}` : undefined}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-err` : `${id}-hint`}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
              setActive(0);
              setError("");
              if (asset && e.target.value.trim().toLowerCase() !== asset.symbol.toLowerCase()) onAsset(null);
            }}
            onFocus={() => setOpen(true)}
            onBlur={() => setTimeout(() => setOpen(false), 120)}
            onKeyDown={onKey}
          />
          {showList && (
            <ul className="combo-list" id={listId} role="listbox" aria-label="Matching assets">
              {options.map((a, i) => (
                <li
                  key={`${a.symbol}-${a.feed}-${i}`}
                  id={`${id}-opt-${i}`}
                  role="option"
                  aria-selected={i === active}
                  className="combo-option"
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => choose(a)}
                >
                  <span className="sym">{a.symbol}</span>
                  <span className="name">{a.name}</span>
                  <span className={`tag ${a.feed !== "none" ? "tag-live" : ""}`}><span className={`class-chip class-${classKey(a)}`}>{a.assetClass}</span> · {feedLabel(a)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        {error ? (
          <p className="field-error" id={`${id}-err`} role="alert">{error}</p>
        ) : !asset && pending ? (
          <p className="field-hint" id={`${id}-hint`} role="status">Checking Coinbase for this pair…</p>
        ) : !asset && lookupError ? (
          <div className="field-hint" id={`${id}-hint`} role="status">
            <p>Coinbase could not be reached to check this pair ({lookupError}).</p>
            <p>
              <button type="button" className="link-button" onClick={() => { setResolved(null); setRetry((n) => n + 1); }}>Check Coinbase again</button>
              {" or "}
              <button type="button" className="link-button" onClick={() => { const c = customAsset(query); if (c) choose(c); }}>use your own CSV prices</button>
            </p>
          </div>
        ) : asset ? (
          <p className="selected-asset" id={`${id}-hint`}>
            <span>{asset.name}</span>
            <span className={`tag ${asset.feed !== "none" ? "tag-live" : ""}`}><span className={`class-chip class-${classKey(asset)}`}>{asset.assetClass}</span> · {feedLabel(asset)}</span>
          </p>
        ) : (
          <p className="field-hint" id={`${id}-hint`} role="status">{searching ? "Searching exchanges and Yahoo Finance…" : "Type a ticker or a name: stocks on any exchange, ETFs, indices, futures, crypto or forex."}</p>
        )}
      </div>

      <fieldset className="horizons">
        <legend className="field-label">Investment horizon</legend>
        <div className="horizon-options">
          {HORIZONS.map((h) => (
            <div className="horizon-option" key={h.id}>
              <input type="radio" id={`${id}-h-${h.id}`} name="horizon" value={h.id} checked={horizon === h.id} onChange={() => onHorizon(h.id)} />
              <label htmlFor={`${id}-h-${h.id}`}>{h.label}<span>{h.span}</span></label>
            </div>
          ))}
        </div>
      </fieldset>

      <div className="composer-foot">
        <p className="price-line">
          <span>{checkoutConnected ? "One report, paid once" : "Free preview today"}</span>
          <strong className="num">{formatPrice(checkoutConnected ? REPORT_PRICE_USD : 0)}</strong>
        </p>
        <button type="submit" className="btn btn-primary btn-block">{checkoutConnected ? "Continue to payment" : "Continue to free preview"}</button>
      </div>
    </form>
  );
}
