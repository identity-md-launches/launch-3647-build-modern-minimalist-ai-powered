import { AGENTS } from "../analysis/agents";
import { REPORT_PRICE_USD, checkoutConnected, formatPrice } from "../config";

export function Roster() {
  return (
    <section className="panel" aria-labelledby="roster-title">
      <div className="panel-head"><h2 id="roster-title">The swarm</h2><p>10 agents, 1 orchestrator</p></div>
      <ol className="roster">
        {AGENTS.map((a, i) => (
          <li key={a.id}>
            <span className="idx">{String(i + 1).padStart(2, "0")}</span>
            <div><strong>{a.name}</strong><span>{a.blurb}</span></div>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function LandingInfo() {
  return (
    <>
      <section className="section" id="method" aria-labelledby="method-title">
        <h2 id="method-title">How a report is made</h2>
        <ol className="steps">
          <li><strong>Search an asset</strong><span>Any stock, ETF, crypto pair, forex pair, commodity or ticker.</span></li>
          <li><strong>Pick a horizon</strong><span>Short, medium or long term changes lookbacks and agent weights.</span></li>
          <li><strong>Pay</strong><span>{formatPrice(REPORT_PRICE_USD)} per report, no subscription.</span></li>
          <li><strong>Agents analyze</strong><span>Each agent scores the asset alone, then the orchestrator challenges them.</span></li>
          <li><strong>Read the report</strong><span>Dashboard, scenario paths, setups and a PDF to keep.</span></li>
        </ol>
      </section>
      <section className="section" id="pricing" aria-labelledby="pricing-title">
        <div className="two-col">
          <div className="prose">
            <h2 id="pricing-title" style={{ color: "var(--color-text)", fontSize: "var(--fs-title)" }}>Pricing</h2>
            <p><span className="num" style={{ color: "var(--color-text)" }}>{formatPrice(REPORT_PRICE_USD)}</span> per report, charged once. Every report includes all ten agents, the orchestrator review, the dashboard and the PDF.</p>
            <p>{checkoutConnected ? "Payment runs through the operator's hosted checkout." : "Checkout is not connected on this deployment yet, so reports run free as previews and nothing is charged."}</p>
          </div>
          <div className="prose" id="data">
            <h2 style={{ color: "var(--color-text)", fontSize: "var(--fs-title)" }}>Data and limits</h2>
            <p>Crypto uses live Coinbase Exchange candles and order book depth. Forex uses daily European Central Bank reference rates. Stocks, ETFs and commodities have no keyless feed, so you import a CSV or preview with clearly labelled simulated prices.</p>
            <p>Agents are on-device quantitative models. Every report shows the data timestamp, lists what was unavailable, and treats price paths as scenarios, not predictions. Nothing here is investment advice.</p>
          </div>
        </div>
      </section>
    </>
  );
}
