import { AGENTS } from "../analysis/agents";
import { AGENT_MODELS, PREVIEW_LABEL, REPORT_PRICE_USD, checkoutConnected, formatPrice, inferenceConnected } from "../config";

export function Roster() {
  return (
    <section className="panel" aria-labelledby="roster-title">
      <div className="panel-head"><h2 id="roster-title">The swarm</h2><p>{inferenceConnected ? "10 agents on separate models, 1 orchestrator" : PREVIEW_LABEL}</p></div>
      <ol className="roster">
        {AGENTS.map((a, i) => (
          <li key={a.id}>
            <span className="idx">{String(i + 1).padStart(2, "0")}</span>
            <div><strong>{a.name}</strong><span>{a.blurb}</span><span className="roster-model">{inferenceConnected ? `Model: ${AGENT_MODELS[a.id]}` : `${a.method}, rule-based`}</span></div>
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
            <p>{inferenceConnected
              ? "Each specialist agent is reviewed by its own AI model through the operator's inference service, and an orchestrator model writes the synthesis. Every report names the model behind each row."
              : `${PREVIEW_LABEL}: the agents are rule-based quantitative models running in your browser, and no AI model is called until the operator connects an inference service.`}</p>
            <p>Every report shows the data timestamp, lists what was unavailable, and treats price paths as scenarios, not predictions. Nothing here is investment advice.</p>
          </div>
        </div>
      </section>
    </>
  );
}
