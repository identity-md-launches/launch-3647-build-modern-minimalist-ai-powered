/**
 * Operator settings. Everything here is meant to be set by whoever hosts the
 * site, at build time through Vite env variables (see README).
 */

/** Price of one report in US dollars. Override with VITE_REPORT_PRICE_USD. */
export const REPORT_PRICE_USD: number = (() => {
  const raw = Number(import.meta.env.VITE_REPORT_PRICE_USD);
  return Number.isFinite(raw) && raw > 0 ? raw : 4;
})();

/**
 * Hosted checkout URL (for example a Stripe Payment Link) owned by the
 * operator. The report order id is appended as client_reference_id.
 */
export const PAYMENT_LINK: string = (import.meta.env.VITE_PAYMENT_LINK ?? "").trim();

/**
 * Operator endpoint that confirms a payment for one order:
 * GET <url>?order=<id> answers {"order":"<id>","paid":true|false}. It must read
 * the payment provider's own record (for example a Stripe webhook store).
 * Opening the checkout tab is never treated as payment.
 */
export const PAYMENT_VERIFY_URL: string = (import.meta.env.VITE_PAYMENT_VERIFY_URL ?? "").trim();

/** Paid reports need both a checkout link and a verification endpoint. */
export const checkoutConnected = PAYMENT_LINK.startsWith("https://") && PAYMENT_VERIFY_URL.startsWith("https://");

/**
 * Operator inference endpoint (a server-side proxy holding the model keys) that accepts
 * an OpenAI-style chat completion body {model, messages} and returns either
 * {choices:[{message:{content}}]} or an Anthropic-style {content:[{text}]}.
 * Empty by default: the site then runs as a quantitative research preview and no
 * AI model is called.
 */
export const INFERENCE_URL: string = (import.meta.env.VITE_AGENT_INFERENCE_URL ?? "").trim();

export const inferenceConnected = INFERENCE_URL.startsWith("https://");

/** Default model per agent, so the specialists run on different models. Override with VITE_AGENT_MODELS (JSON object keyed by agent id, plus "orchestrator"). */
const DEFAULT_MODELS: Record<string, string> = {
  price: "claude-sonnet-5-5",
  volume: "claude-haiku-5-5",
  technical: "claude-fable-5-2",
  patterns: "claude-sonnet-5-5",
  mtf: "claude-haiku-5-5",
  context: "claude-fable-5-2",
  fundamentals: "claude-sonnet-5-5",
  sentiment: "claude-haiku-5-5",
  flow: "claude-fable-5-2",
  risk: "claude-sonnet-5-5",
  orchestrator: "claude-opus-5-5",
};

export const AGENT_MODELS: Record<string, string> = (() => {
  try {
    const raw = import.meta.env.VITE_AGENT_MODELS;
    const parsed = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    return { ...DEFAULT_MODELS, ...parsed };
  } catch {
    return DEFAULT_MODELS;
  }
})();

/** Label used everywhere while no inference endpoint is configured. */
export const PREVIEW_LABEL = "Quantitative research preview";

export const formatPrice = (usd: number) =>
  usd.toLocaleString("en-US", { style: "currency", currency: "USD" });

/**
 * Relay for Yahoo Finance (stocks, ETFs, indices, futures), which sends no CORS headers.
 * VITE_MARKET_DATA_URL is the operator's own relay: either a prefix the encoded Yahoo URL
 * is appended to, or a template containing {url}. proxy/market-relay.worker.js is a
 * ready Cloudflare Worker. Unset, the public allorigins relay is used; "off" disables
 * Yahoo, and those assets fall back to CSV import or simulated preview.
 */
const RELAY_RAW = (import.meta.env.VITE_MARKET_DATA_URL ?? "").trim();
export const MARKET_RELAY: string = RELAY_RAW === "off" ? "" : RELAY_RAW.startsWith("https://") ? RELAY_RAW : "https://api.allorigins.win/raw?url=";
export const relayEnabled = MARKET_RELAY !== "";
/** True while the default public relay is in use, so the interface can say so. */
export const publicRelay = relayEnabled && !RELAY_RAW.startsWith("https://");
