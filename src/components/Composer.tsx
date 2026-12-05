import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { CATALOG, customAsset, pairParts, searchCatalog } from "../data/catalog";
import { resolveCoinbasePair } from "../data/providers";
import { HORIZONS, type Asset, type Horizon } from "../data/types";
import { REPORT_PRICE_USD, checkoutConnected, formatPrice } from "../config";

interface Props {
  asset: Asset | null;
  horizon: Horizon;
  onAsset: (a: Asset | null) => void;
  onHorizon: (h: Horizon) => void;
  onContinue: () => void;
}

export const feedLabel = (a: Asset) => (a.feed === "none" ? "CSV or demo" : "Live data");

export function Composer({ asset, horizon, onAsset, onHorizon, onContinue }: Props) {
  const id = useId();
  const [query, setQuery] = useState(asset?.symbol ?? "");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [error, setError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  // A typed pair such as BTC/EUR or ETH-BTC is looked up in the Coinbase product
  // catalog before it falls back to a custom instrument.
  const [resolved, setResolved] = useState<{ q: string; asset: Asset | null; pending: boolean }>({ q: "", asset: null, pending: false });

  useEffect(() => {
    const q = query.trim().toUpperCase();
    const parts = pairParts(q);
    const isFx = customAsset(q)?.assetClass === "Forex";
    const inCatalog = CATALOG.some((a) => a.symbol === q);
    if (!parts || isFx || inCatalog) { setResolved({ q, asset: null, pending: false }); return; }
    const ctrl = new AbortController();
    setResolved({ q, asset: null, pending: true });
    const timer = setTimeout(() => {
      resolveCoinbasePair(q, ctrl.signal).then((a) => {
        if (!ctrl.signal.aborted) setResolved({ q, asset: a, pending: false });
      });
    }, 200);
    return () => { clearTimeout(timer); ctrl.abort(); };
  }, [query]);

  const pairAsset = resolved.q === query.trim().toUpperCase() ? resolved.asset : null;

  const options = useMemo(() => {
    const found = searchCatalog(query);
    const exact = found.some((a) => a.symbol.toLowerCase() === query.trim().toLowerCase());
    if (pairAsset) return [pairAsset, ...found.filter((a) => a.symbol !== pairAsset.symbol)];
    const custom = query.trim() && !exact ? customAsset(query) : null;
    return custom ? [...found, custom] : found;
  }, [query, pairAsset]);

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
            placeholder="BTC, AAPL, EUR/USD, gold…"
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
                  <span className={`tag ${a.feed !== "none" ? "tag-live" : ""}`}>{a.assetClass} · {feedLabel(a)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        {error ? (
          <p className="field-error" id={`${id}-err`} role="alert">{error}</p>
        ) : asset ? (
          <p className="selected-asset" id={`${id}-hint`}>
            <span>{asset.name}</span>
            <span className={`tag ${asset.feed !== "none" ? "tag-live" : ""}`}>{asset.assetClass} · {feedLabel(asset)}</span>
          </p>
        ) : (
          <p className="field-hint" id={`${id}-hint`}>{resolved.pending ? "Checking Coinbase for this pair…" : "Stocks, ETFs, crypto, forex, commodities or any ticker."}</p>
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
