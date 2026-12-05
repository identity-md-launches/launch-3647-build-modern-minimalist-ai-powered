import { useEffect, useRef, useState } from "react";
import type { Report as ReportT } from "./analysis/orchestrator";
import { HORIZONS, type Asset, type Horizon } from "./data/types";
import { CATALOG } from "./data/catalog";
import { PREVIEW_LABEL, REPORT_PRICE_USD, checkoutConnected, formatPrice, inferenceConnected } from "./config";
import { Checkout, newOrderId, type DataChoice } from "./components/Checkout";
import { Composer } from "./components/Composer";
import { LandingInfo, Roster } from "./components/Landing";
import { Progress } from "./components/Progress";
import { Report } from "./components/Report";
import { Markets } from "./components/Markets";

type Stage = "compose" | "pay" | "analyze" | "report";

function Logo() {
  return (
    <svg width="24" height="24" viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="#1d4ed8" />
      <path d="M7 21l6-6 4 4 8-9" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="25" cy="10" r="2.5" fill="#fff" />
    </svg>
  );
}

export default function App({ pace }: { pace?: number }) {
  const [stage, setStage] = useState<Stage>("compose");
  const [asset, setAsset] = useState<Asset | null>(CATALOG[0]);
  const [horizon, setHorizon] = useState<Horizon>("medium");
  const [choice, setChoice] = useState<DataChoice>("csv");
  const [csv, setCsv] = useState<{ name: string; text: string } | null>(null);
  const [report, setReport] = useState<ReportT | null>(null);
  // Per-run override: a data outage can switch one run to simulated prices without
  // changing the selected asset or its live feed.
  const [simulateRun, setSimulateRun] = useState(false);
  const runMode: DataChoice = simulateRun ? "simulated" : asset && asset.feed !== "none" ? "live" : choice;
  // The checkout order and its confirmation live here, not in Checkout, so leaving the
  // step (for example to fix a data file after an error) never discards a payment.
  const [order, setOrder] = useState(() => ({ id: newOrderId(), key: "" }));
  const [paid, setPaid] = useState<{ order: string; key: string; asset: Asset; horizon: Horizon } | null>(null);
  const keyOf = (a: Asset, h: Horizon) => `${a.symbol}|${a.feed}|${a.feedId ?? ""}|${h}`;
  const currentKey = asset ? keyOf(asset, horizon) : "";
  const paidHere = !!paid && paid.key === currentKey;
  const first = useRef(true);
  const [pickNonce, setPickNonce] = useState(0);
  const pick = (a: Asset) => { setAsset(a); setPickNonce((n) => n + 1); };

  useEffect(() => {
    if (first.current) { first.current = false; return; }
    window.scrollTo({ top: 0 });
    const h = document.getElementById("flow-title") ?? document.getElementById("hero-title");
    h?.focus({ preventScroll: true });
  }, [stage]);

  const go = (s: Stage) => {
    if (s === "compose" || s === "pay") setSimulateRun(false);
    setStage(s);
  };

  const toCheckout = () => {
    if (paid && paid.key !== currentKey) {
      // The visitor deliberately chose a different asset or horizon: that is a new report and a new order.
      setPaid(null);
      setOrder({ id: newOrderId(), key: currentKey });
    } else if (!paid && order.key !== currentKey) setOrder({ id: newOrderId(), key: currentKey });
    go("pay");
  };


  return (
    <>
      <a className="skip-link" href="#main">Skip to content</a>
      <header className="site-header">
        <div className="shell">
          <a className="brand" href="./" onClick={(e) => { e.preventDefault(); go("compose"); }}><Logo />Quorum</a>
          <nav className="header-nav" aria-label="Site">
            {stage === "compose" ? (
              <>
                <a href="#markets">Markets</a>
                <a href="#method">Method</a>
                <a href="#pricing">Pricing</a>
              </>
            ) : (
              <a href="./" onClick={(e) => { e.preventDefault(); setReport(null); go("compose"); }}>New analysis</a>
            )}
          </nav>
        </div>
      </header>
      <main id="main" className="shell">
        {stage === "compose" && (
          <>
            <div className="hero">
              <div className="hero-main">
                <div className="hero-copy">
                  <h1 id="hero-title" tabIndex={-1}>{checkoutConnected ? `Market reports for ${formatPrice(REPORT_PRICE_USD).replace(".00", "")}` : "Institutional market reports, on demand"}</h1>
                  <p className="hero-lead">Pick any stock, coin, currency or commodity and ten specialist agents grade it for you.</p>
                </div>
                <Composer asset={asset} horizon={horizon} onAsset={setAsset} onHorizon={setHorizon} onContinue={toCheckout} pickNonce={pickNonce} />
                {!inferenceConnected && <p className="mode-note"><span className="badge badge-sim">{PREVIEW_LABEL}</span> Rule-based agents, no AI model yet.</p>}
                {paid && (
                  <div className="notice" style={{ marginTop: "var(--space-3)" }} role="status">
                    <p><strong>Paid report waiting:</strong> order <span className="num">{paid.order.slice(0, 8)}</span> for <span className="num">{paid.asset.symbol}</span> · {HORIZONS.find((h) => h.id === paid.horizon)!.label} has not been delivered yet. Continuing with a different asset or horizon starts a new order.</p>
                    <p style={{ marginTop: "var(--space-2)" }}><button type="button" className="link-button" onClick={() => { setAsset(paid.asset); setHorizon(paid.horizon); go("pay"); }}>Resume paid analysis</button></p>
                  </div>
                )}
              </div>
              <div className="hero-side">
                <Markets selected={asset} onPick={pick} />
                <Roster />
              </div>
            </div>
            <LandingInfo />
          </>
        )}
        {stage === "pay" && asset && (
          <Checkout asset={asset} horizon={horizon} choice={choice} csv={csv} onChoice={setChoice} onCsv={setCsv}
            order={paidHere ? paid!.order : order.id} paid={paidHere}
            onPaid={(id) => { setPaid({ order: id, key: currentKey, asset, horizon }); go("analyze"); }}
            onNewOrder={() => setOrder({ id: newOrderId(), key: currentKey })}
            onBack={() => go("compose")} onStart={() => go("analyze")}
            onStartPreview={() => { setSimulateRun(true); setStage("analyze"); }} />
        )}
        {stage === "analyze" && asset && (
          <Progress asset={asset} horizon={horizon} mode={runMode} csv={csv} pace={pace}
            onDone={(r) => {
              // Delivery consumes the entitlement; a simulated preview never does.
              if (!simulateRun && paidHere) { setPaid(null); setOrder({ id: newOrderId(), key: "" }); }
              setReport(r); go("report");
            }}
            onBack={() => go("pay")}
            onSimulate={() => setSimulateRun(true)} />
        )}
        {stage === "report" && report && <Report report={report} onNew={() => { setReport(null); go("compose"); }} />}
      </main>
      <footer className="site-footer">
        <div className="shell">
          <p>Quorum produces {inferenceConnected ? "AI-assisted" : "quantitative, rule-based"} research for education. It is not investment advice. Scenario paths describe possibilities under stated assumptions and are not predictions. Market data: Coinbase Exchange, Binance, Yahoo Finance (through a relay) and European Central Bank reference rates via Frankfurter, each timestamped in the report. Charts and technical ratings by TradingView.</p>
        </div>
      </footer>
    </>
  );
}
