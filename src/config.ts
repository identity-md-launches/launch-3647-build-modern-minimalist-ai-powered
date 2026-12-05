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
 * operator. Empty by default: the site has no payment account of its own,
 * so reports run as a free preview until the operator sets VITE_PAYMENT_LINK.
 */
export const PAYMENT_LINK: string = (import.meta.env.VITE_PAYMENT_LINK ?? "").trim();

export const checkoutConnected = PAYMENT_LINK.startsWith("https://");

export const formatPrice = (usd: number) =>
  usd.toLocaleString("en-US", { style: "currency", currency: "USD" });
