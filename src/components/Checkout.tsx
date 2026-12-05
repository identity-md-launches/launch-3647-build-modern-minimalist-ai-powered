import { useId, useState, type ChangeEvent } from "react";
import { HORIZONS, type Asset, type Horizon } from "../data/types";
import { PAYMENT_LINK, PAYMENT_VERIFY_URL, PREVIEW_LABEL, REPORT_PRICE_USD, checkoutConnected, formatPrice, inferenceConnected, publicRelay } from "../config";
import { TradingViewWidget } from "./TradingView";
import { Stepper } from "./Stepper";
import { parseCsvDetailed } from "../data/providers";
import { MIN_BARS } from "../analysis/orchestrator";

export type DataChoice = "live" | "csv" | "simulated";

interface Props {
  asset: Asset;
  horizon: Horizon;
  choice: DataChoice;
  csv: { name: string; text: string } | null;
  onChoice: (c: DataChoice) => void;
  onCsv: (f: { name: string; text: string } | null) => void;
  /** Checkout order for this asset and horizon; kept by App so it survives leaving this step. */
  order: string;
  /** True when the provider already confirmed `order` and its report has not been delivered. */
  paid: boolean;
  onPaid: (order: string) => void;
  onNewOrder: () => void;
  onBack: () => void;
  onStart: () => void;
  /** Free preview route with simulated prices, offered beside paid checkout. */
  onStartPreview: () => void;
}

type PayState = "idle" | "pending" | "checking" | "unconfirmed" | "error";

export const newOrderId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `q-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

/** Asks the operator's endpoint whether the provider recorded payment for this order. */
export async function verifyPayment(order: string, fetchImpl: typeof fetch = fetch): Promise<boolean> {
  const sep = PAYMENT_VERIFY_URL.includes("?") ? "&" : "?";
  const res = await fetchImpl(`${PAYMENT_VERIFY_URL}${sep}order=${encodeURIComponent(order)}`, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`payment check answered ${res.status}`);
  const body = (await res.json()) as { order?: string; paid?: boolean };
  return body.paid === true && body.order === order;
}

export function checkoutUrl(order: string) {
  const sep = PAYMENT_LINK.includes("?") ? "&" : "?";
  return `${PAYMENT_LINK}${sep}client_reference_id=${encodeURIComponent(order)}`;
}

export function Checkout({ asset, horizon, choice, csv, onChoice, onCsv, order, paid, onPaid, onNewOrder, onBack, onStart, onStartPreview }: Props) {
  const id = useId();
  const [pay, setPay] = useState<PayState>("idle");
  const [payError, setPayError] = useState("");
  const [csvError, setCsvError] = useState("");
  const hz = HORIZONS.find((h) => h.id === horizon)!;
  const live = asset.feed !== "none";
  const ready = live || choice === "simulated" || (choice === "csv" && csv);

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    setCsvError("");
    if (!f) return onCsv(null);
    if (f.size > 5_000_000) {
      setCsvError("That file is over 5 MB. Export daily bars only.");
      return onCsv(null);
    }
    const text = await f.text();
    // Validate before payment: a file the analysis would refuse must never reach checkout.
    try {
      const n = parseCsvDetailed(text).candles.length;
      if (n < MIN_BARS) {
        setCsvError(`${f.name} has ${n} daily ${n === 1 ? "bar" : "bars"}; at least ${MIN_BARS} are needed. Add more history and choose the file again.`);
        return onCsv(null);
      }
    } catch (err) {
      setCsvError(err instanceof Error ? err.message : String(err));
      return onCsv(null);
    }
    onCsv({ name: f.name, text });
  };

  const openCheckout = () => {
    setPay("pending");
    setPayError("");
  };
  const retryCheckout = () => {
    onNewOrder();
    setPay("idle");
    setPayError("");
  };
  const check = async () => {
    setPay("checking");
    try {
      if (await verifyPayment(order)) onPaid(order);
      else setPay("unconfirmed");
    } catch (e) {
      setPayError(e instanceof Error ? e.message : String(e));
      setPay("error");
    }
  };

  const sourceText =
    asset.feed === "coinbase" ? "Live daily candles and order book from Coinbase Exchange, fetched when the analysis starts."
    : asset.feed === "binance" ? "Live daily candles and order book from Binance spot, fetched when the analysis starts."
    : asset.feed === "yahoo" ? `Daily bars from Yahoo Finance${publicRelay ? " through the public allorigins relay" : " through the operator's relay"}, fetched when the analysis starts.`
    : asset.feed === "frankfurter" ? "Live daily reference rates from the European Central Bank (via Frankfurter), fetched when the analysis starts."
    : null;

  return (
    <section className="flow" aria-labelledby="flow-title">
      <Stepper current={2} />
      <h1 id="flow-title" tabIndex={-1}>{checkoutConnected ? "Pay and start the analysis" : "Set up your free preview"}</h1>
      <div className="panel">
        <dl className="summary-list">
          <div><dt>Asset</dt><dd><span className="num">{asset.symbol}</span> · {asset.name}</dd></div>
          <div><dt>Horizon</dt><dd>{hz.label}, {hz.span}</dd></div>
          <div><dt>Agents</dt><dd>{inferenceConnected ? "10 specialist agents on separate AI models and 1 orchestrator model" : `10 specialist agents and 1 orchestrator. ${PREVIEW_LABEL}: rule-based quantitative models, no AI model is called.`}</dd></div>
          <div><dt>Includes</dt><dd>Interactive dashboard, scenario paths, trading setups and a PDF report</dd></div>
          <div>
            <dt>Market data</dt>
            <dd>
              {sourceText ?? (
                <fieldset className="horizons">
                  <legend className="sr-only">Market data source</legend>
                  <p className="secondary">No keyless live feed covers {asset.symbol}. Choose a data source:</p>
                  <label className="choice">
                    <input type="radio" name={`${id}-src`} checked={choice === "csv"} onChange={() => onChoice("csv")} />
                    <span>Import daily prices (CSV with Date and Close columns; Open, High, Low and Volume improve the report)</span>
                  </label>
                  {choice === "csv" && (
                    <div className="field">
                      <label className="sr-only" htmlFor={`${id}-file`}>CSV file</label>
                      <input id={`${id}-file`} className="file-input" type="file" accept=".csv,text/csv" onChange={onFile} />
                      {csv && <p className="field-hint">Loaded {csv.name}</p>}
                      {csvError && <p className="field-error" role="alert">{csvError}</p>}
                    </div>
                  )}
                  <label className="choice">
                    <input type="radio" name={`${id}-src`} checked={choice === "simulated"} onChange={() => onChoice("simulated")} />
                    <span>Preview with simulated prices (labelled as simulated everywhere, not market data)</span>
                  </label>
                </fieldset>
              )}
            </dd>
          </div>
        </dl>
        {asset.tv && (
          <details className="tv-details">
            <summary>Check the chart on TradingView</summary>
            <TradingViewWidget symbol={asset.tv} kind="advanced-chart" title={`TradingView chart for ${asset.symbol}`} height={360} />
          </details>
        )}
        <p className="total">
          <span>Total today</span>
          <span className="num">{formatPrice(checkoutConnected ? REPORT_PRICE_USD : 0)}</span>
        </p>
      </div>

      {checkoutConnected && paid ? (
        <p className="notice" role="status"><strong>Payment confirmed</strong> for order <span className="num">{order.slice(0, 8)}</span>. Correct the data source if needed, then resume. No new payment is taken.</p>
      ) : !checkoutConnected ? (
        <p className="notice notice-warn">Checkout is not connected on this site yet, so this report runs as a free preview. Nothing is charged. The planned price is {formatPrice(REPORT_PRICE_USD)} per report.</p>
      ) : pay === "idle" ? (
        <p className="notice">Payment opens the operator's secure checkout in a new tab. The analysis starts only after the payment provider confirms order <span className="num">{order.slice(0, 8)}</span>.</p>
      ) : pay === "pending" || pay === "checking" ? (
        <p className="notice" role="status">Waiting for payment confirmation for order <span className="num">{order.slice(0, 8)}</span>. Finish checkout in the other tab, then check the payment here.</p>
      ) : pay === "unconfirmed" ? (
        <p className="notice notice-error" role="alert"><strong>Payment not confirmed.</strong> The provider has no completed payment for order <span className="num">{order.slice(0, 8)}</span>. If you just paid, check again in a moment, or start a new checkout.</p>
      ) : (
        <p className="notice notice-error" role="alert"><strong>Payment not confirmed.</strong> The payment check failed ({payError}). Try again or start a new checkout.</p>
      )}

      <div className="actions">
        {!checkoutConnected ? (
          <button type="button" className="btn btn-primary" onClick={onStart} disabled={!ready}>Run free preview</button>
        ) : paid ? (
          <button type="button" className="btn btn-primary" onClick={onStart} disabled={!ready}>Resume paid analysis</button>
        ) : pay === "idle" ? (
          <a className="btn btn-primary" href={ready ? checkoutUrl(order) : undefined} target="_blank" rel="noopener noreferrer"
            onClick={(e) => { if (!ready) { e.preventDefault(); return; } openCheckout(); }} aria-disabled={!ready}>
            Pay {formatPrice(REPORT_PRICE_USD)}
          </a>
        ) : (
          <>
            <button type="button" className="btn btn-primary" onClick={check} disabled={pay === "checking"}>
              {pay === "checking" ? "Checking payment…" : "Check payment"}
            </button>
            {pay !== "pending" && pay !== "checking" && (
              <button type="button" className="btn" onClick={retryCheckout}>Start a new checkout</button>
            )}
          </>
        )}
        <button type="button" className="btn btn-ghost" onClick={onBack}>Change asset or horizon</button>
      </div>
      {checkoutConnected && !paid && (
        <p className="field-hint">
          Want to see the method first?{" "}
          <button type="button" className="link-button" onClick={onStartPreview}>Run a free preview with simulated prices</button>
        </p>
      )}
      {!ready && <p className="field-hint">Choose a CSV file or the simulated preview to continue.</p>}
    </section>
  );
}
