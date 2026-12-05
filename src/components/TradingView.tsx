import { useEffect, useRef } from "react";

type Kind = "advanced-chart" | "technical-analysis";

/**
 * Embeds a TradingView widget for any symbol. The widget renders in TradingView's own
 * iframe from their CDN, so it covers every market TradingView lists, including ones
 * no keyless feed reaches. It is a visual cross-check; the swarm scores its own data.
 */
export function TradingViewWidget({ symbol, kind, title, height = 420 }: { symbol: string; kind: Kind; title: string; height?: number }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    el.innerHTML = '<div class="tradingview-widget-container__widget" style="height:100%;width:100%"></div>';
    const config = kind === "advanced-chart"
      ? { autosize: true, symbol, interval: "D", timezone: "Etc/UTC", theme: "light", style: "1", locale: "en", allow_symbol_change: true, hide_side_toolbar: true, backgroundColor: "#ffffff", support_host: "https://www.tradingview.com" }
      : { interval: "1D", width: "100%", height: "100%", isTransparent: true, symbol, showIntervalTabs: true, displayMode: "single", locale: "en", colorTheme: "light" };
    const s = document.createElement("script");
    s.src = `https://s3.tradingview.com/external-embedding/embed-widget-${kind}.js`;
    s.async = true;
    s.type = "text/javascript";
    s.text = JSON.stringify(config);
    el.appendChild(s);
    return () => { el.innerHTML = ""; };
  }, [symbol, kind]);
  return (
    <div className="tv-frame" style={{ height }} role="region" aria-label={title}>
      <div ref={host} className="tradingview-widget-container" style={{ height: "100%", width: "100%" }} />
    </div>
  );
}
