/**
 * Quorum market data relay: a Cloudflare Worker that forwards GET requests to
 * Yahoo Finance's public chart and search endpoints and adds CORS headers, so
 * the static site can load stocks, ETFs, indices and futures without relying
 * on the public allorigins relay.
 *
 * Deploy: `npx wrangler deploy proxy/market-relay.worker.js --name quorum-relay`
 * (or paste it into the Cloudflare dashboard), then build the site with
 *   VITE_MARKET_DATA_URL="https://quorum-relay.<your-subdomain>.workers.dev/?url="
 *
 * Only Yahoo Finance hosts and read-only paths are forwarded. Set ALLOWED_ORIGIN
 * to your site's origin to stop other sites from using your relay.
 */
const HOSTS = new Set(["query1.finance.yahoo.com", "query2.finance.yahoo.com"]);
const PATHS = [/^\/v8\/finance\/chart\//, /^\/v1\/finance\/search$/];

export default {
  async fetch(request, env) {
    const origin = env.ALLOWED_ORIGIN || "*";
    const cors = { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Methods": "GET", Vary: "Origin" };
    if (request.method === "OPTIONS") return new Response(null, { headers: cors });
    if (request.method !== "GET") return new Response("Method not allowed", { status: 405, headers: cors });
    let target;
    try {
      target = new URL(new URL(request.url).searchParams.get("url") || "");
    } catch {
      return new Response("Pass the Yahoo Finance URL as ?url=", { status: 400, headers: cors });
    }
    if (target.protocol !== "https:" || !HOSTS.has(target.hostname) || !PATHS.some((p) => p.test(target.pathname))) {
      return new Response("Only Yahoo Finance chart and search requests are relayed", { status: 403, headers: cors });
    }
    const upstream = await fetch(target.toString(), {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; quorum-relay)", Accept: "application/json" },
      cf: { cacheTtl: 300, cacheEverything: true },
    });
    const headers = new Headers(cors);
    headers.set("Content-Type", upstream.headers.get("Content-Type") || "application/json");
    headers.set("Cache-Control", "public, max-age=300");
    return new Response(upstream.body, { status: upstream.status, headers });
  },
};
