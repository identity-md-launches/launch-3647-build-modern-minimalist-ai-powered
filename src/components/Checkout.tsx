import { useId, useState, type ChangeEvent } from "react";
import { HORIZONS, type Asset, type Horizon } from "../data/types";
import { PAYMENT_LINK, REPORT_PRICE_USD, checkoutConnected, formatPrice } from "../config";
import { Stepper } from "./Stepper";

export type DataChoice = "live" | "csv" | "simulated";

interface Props {
  asset: Asset;
  horizon: Horizon;
  choice: DataChoice;
  csv: { name: string; text: string } | null;
  onChoice: (c: DataChoice) => void;
  onCsv: (f: { name: string; text: string } | null) => void;
  onBack: () => void;
  onStart: () => void;
}

export function Checkout({ asset, horizon, choice, csv, onChoice, onCsv, onBack, onStart }: Props) {
  const id = useId();
  const [paymentOpened, setPaymentOpened] = useState(false);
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
    onCsv({ name: f.name, text: await f.text() });
  };

  const sourceText =
    asset.feed === "coinbase" ? "Live daily candles and order book from Coinbase Exchange, fetched when the analysis starts."
    : asset.feed === "frankfurter" ? "Live daily reference rates from the European Central Bank (via Frankfurter), fetched when the analysis starts."
    : null;

  return (
    <section className="flow" aria-labelledby="flow-title">
      <Stepper current={2} />
      <h1 id="flow-title" tabIndex={-1}>Pay and start the analysis</h1>
      <div className="panel">
        <dl className="summary-list">
          <div><dt>Asset</dt><dd><span className="num">{asset.symbol}</span> · {asset.name}</dd></div>
          <div><dt>Horizon</dt><dd>{hz.label}, {hz.span}</dd></div>
          <div><dt>Agents</dt><dd>10 specialist agents and 1 orchestrator</dd></div>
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
        <p className="total"><span>Total</span><span className="num">{formatPrice(REPORT_PRICE_USD)}</span></p>
      </div>

      {checkoutConnected ? (
        <p className="notice">Payment opens the operator's secure checkout in a new tab. Come back here when it is done to start the analysis.</p>
      ) : (
        <p className="notice notice-warn">Checkout is not connected on this site yet, so this report runs as a free preview. Nothing is charged.</p>
      )}

      <div className="actions">
        {checkoutConnected && !paymentOpened ? (
          <a className="btn btn-primary" href={PAYMENT_LINK} target="_blank" rel="noopener noreferrer" onClick={() => setPaymentOpened(true)} aria-disabled={!ready}>
            Pay {formatPrice(REPORT_PRICE_USD)}
          </a>
        ) : (
          <button type="button" className="btn btn-primary" onClick={onStart} disabled={!ready}>
            {checkoutConnected ? "I have paid, start the analysis" : "Run free preview"}
          </button>
        )}
        <button type="button" className="btn btn-ghost" onClick={onBack}>Change asset or horizon</button>
      </div>
      {!ready && <p className="field-hint">Choose a CSV file or the simulated preview to continue.</p>}
    </section>
  );
}
