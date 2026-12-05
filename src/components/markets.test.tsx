import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

beforeEach(() => {
  vi.resetModules();
  Element.prototype.scrollIntoView = vi.fn();
  window.scrollTo = vi.fn() as never;
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

function marketFetch() {
  return vi.fn(async (input: string) => {
    const url = decodeURIComponent(String(input));
    if (url.includes("ticker/24hr")) return json([{ symbol: "BTCUSDT", lastPrice: "91234.5", priceChangePercent: "1.5" }, { symbol: "ETHUSDT", lastPrice: "3100", priceChangePercent: "-2.25" }]);
    if (url.includes("ticker/price")) return json([{ symbol: "RENDERUSDT" }, { symbol: "BTCUSDT" }]);
    if (url.includes("coingecko")) return json({ coins: [{ symbol: "render", name: "Render", market_cap_rank: 60 }] });
    if (url.includes("finance/search")) return json({ quotes: [{ symbol: "RNDR.L", shortname: "Render plc", quoteType: "EQUITY", exchange: "LSE", exchDisp: "London" }] });
    if (url.includes("finance/chart/NVDA")) return json({ chart: { error: null, result: [{ meta: { symbol: "NVDA" }, timestamp: [1, 2], indicators: { quote: [{ open: [1, 1], high: [1, 1], low: [1, 1], close: [100, 110], volume: [1, 1] }] } }] } });
    return json({}, 404);
  });
}

describe("markets watchlist and broad search", () => {
  it("shows live quotes with signed change and fills the form on click", async () => {
    vi.stubGlobal("fetch", marketFetch());
    const App = (await import("../App")).default;
    render(<App pace={0} />);
    const list = screen.getByRole("region", { name: "Markets" });
    expect(await within(list).findByText("91,235")).toBeTruthy();
    expect(within(list).getByText("+1.50%").className).toMatch(/c-bull/);
    expect(within(list).getByText("−2.25%").className).toMatch(/c-bear/);
    expect(await within(list).findByText("+10.00%")).toBeTruthy();
    await userEvent.click(within(list).getByRole("button", { name: /^NVDA/ }));
    expect((screen.getByRole("combobox") as HTMLInputElement).value).toBe("NVDA");
    expect(within(list).getByRole("button", { name: /^NVDA/ }).getAttribute("aria-pressed")).toBe("true");
    expect(document.querySelector(".selected-asset")!.textContent).toMatch(/Stock · Live data/);
    await userEvent.click(screen.getByRole("button", { name: "Continue to free preview" }));
    expect(screen.getByText(/Daily bars from Yahoo Finance through the public allorigins relay/)).toBeTruthy();
    expect(screen.getByText("Check the chart on TradingView")).toBeTruthy();
  });

  it("finds coins and listed shares the built-in list does not know", async () => {
    vi.stubGlobal("fetch", marketFetch());
    const App = (await import("../App")).default;
    render(<App pace={0} />);
    const input = screen.getByRole("combobox");
    await userEvent.clear(input);
    await userEvent.type(input, "render");
    const coin = await screen.findByRole("option", { name: /^RENDER\/USDT/ }, { timeout: 3000 });
    expect(coin.textContent).toMatch(/Crypto · Live data/);
    expect((await screen.findByRole("option", { name: /^RNDR\.L/ })).textContent).toMatch(/Stock · Live data/);
    await userEvent.click(coin);
    await userEvent.click(screen.getByRole("button", { name: "Continue to free preview" }));
    expect(screen.getByText(/Live daily candles and order book from Binance spot/)).toBeTruthy();
  });
});
