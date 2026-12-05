import { useEffect, useRef, useState } from "react";
import type { Report as ReportT } from "./analysis/orchestrator";
import type { Asset, Horizon } from "./data/types";
import { CATALOG } from "./data/catalog";
import { PREVIEW_LABEL, REPORT_PRICE_USD, checkoutConnected, formatPrice, inferenceConnected } from "./config";
import { Checkout, type DataChoice } from "./components/Checkout";
import { Composer } from "./components/Composer";
import { LandingInfo, Roster } from "./components/Landing";
import { Progress } from "./components/Progress";
import { Report } from "./components/Report";

type Stage = "compose" | "pay" | "analyze" | "report";

function Logo() {
  return (
    <svg width="24" height="24" viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="#2563eb" />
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
  const first = useRef(true);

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

  return (
    <>
      <a className="skip-link" href="#main">Skip to content</a>
      <header className="site-header">
        <div className="shell">
          <a className="brand" href="./" onClick={(e) => { e.preventDefault(); go("compose"); }}><Logo />Quorum</a>
          <nav className="header-nav" aria-label="Site">
            {stage === "compose" ? (
              <>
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
              <div>
                <div className="hero-copy">
                  <h1 id="hero-title" tabIndex={-1}>{checkoutConnected ? `A ten-agent market report for ${formatPrice(REPORT_PRICE_USD).replace(".00", "")}` : "Preview a market report"}</h1>
                  <p className="hero-lead">Search any stock, coin, currency or commodity, pick a horizon, and ten specialist agents plus an orchestrator write you an institutional-style assessment.</p>
                  {!inferenceConnected && <p className="mode-note"><span className="badge badge-sim">{PREVIEW_LABEL}</span> Agents use rule-based quantitative models in your browser. No AI model is called yet.</p>}
                </div>
                <Composer asset={asset} horizon={horizon} onAsset={setAsset} onHorizon={setHorizon} onContinue={() => go("pay")} />
              </div>
              <Roster />
            </div>
            <LandingInfo />
          </>
        )}
        {stage === "pay" && asset && (
          <Checkout asset={asset} horizon={horizon} choice={choice} csv={csv} onChoice={setChoice} onCsv={setCsv}
            onBack={() => go("compose")} onStart={() => go("analyze")}
            onStartPreview={() => { setSimulateRun(true); setStage("analyze"); }} />
        )}
        {stage === "analyze" && asset && (
          <Progress asset={asset} horizon={horizon} mode={runMode} csv={csv} pace={pace}
            onDone={(r) => { setReport(r); go("report"); }}
            onBack={() => go("pay")}
            onSimulate={() => setSimulateRun(true)} />
        )}
        {stage === "report" && report && <Report report={report} onNew={() => { setReport(null); go("compose"); }} />}
      </main>
      <footer className="site-footer">
        <div className="shell">
          <p>Quorum produces {inferenceConnected ? "AI-assisted" : "quantitative, rule-based"} research for education. It is not investment advice. Scenario paths describe possibilities under stated assumptions and are not predictions. Market data: Coinbase Exchange and European Central Bank reference rates via Frankfurter, each timestamped in the report.</p>
        </div>
      </footer>
    </>
  );
}
