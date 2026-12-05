import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

beforeEach(() => {
  vi.resetModules();
  Element.prototype.scrollIntoView = vi.fn();
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
  window.scrollTo = vi.fn() as never;
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function loadApp() {
  return (await import("../App")).default;
}

describe("free preview copy when checkout is not connected", () => {
  it("says what the next click does and that it costs $0.00", async () => {
    const App = await loadApp();
    render(<App pace={0} />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Institutional market reports, on demand");
    expect(screen.getByText("Free preview today").nextSibling?.textContent).toBe("$0.00");
    await userEvent.click(screen.getByRole("button", { name: "Continue to free preview" }));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Set up your free preview");
    expect(screen.getByText("Total today").nextSibling?.textContent).toBe("$0.00");
    expect(Array.from(document.querySelectorAll(".stepper li")).map((li) => li.textContent)).toContain("3. Preview setup");
    expect(screen.getAllByText(/Quantitative research preview/).length).toBeGreaterThan(0);
  });
});

describe("verified checkout", () => {
  it("stays pending until the provider confirms this order, and allows another attempt", async () => {
    vi.stubEnv("VITE_PAYMENT_LINK", "https://pay.example.test/link");
    vi.stubEnv("VITE_PAYMENT_VERIFY_URL", "https://verify.example.test/check");
    let paid = false;
    const fetchMock = vi.fn(async (url: string) => {
      if (url.startsWith("https://verify.example.test/check")) {
        const order = new URL(url).searchParams.get("order");
        return json({ order, paid });
      }
      return json({ message: "unavailable" }, 503);
    });
    vi.stubGlobal("fetch", fetchMock);
    const App = await loadApp();
    render(<App pace={0} />);
    await userEvent.click(screen.getByRole("button", { name: "Continue to payment" }));
    const pay = screen.getByRole("link", { name: /Pay \$4\.00/ });
    expect(pay.getAttribute("href")).toMatch(/client_reference_id=/);
    fireEvent.click(pay);
    expect(screen.queryByText(/I have paid/)).toBeNull();
    expect(screen.getByText(/Waiting for payment confirmation/)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Check payment" }));
    await screen.findByText("Payment not confirmed.");
    expect(screen.queryByRole("heading", { name: /Analyzing/ })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Start a new checkout" }));
    fireEvent.click(screen.getByRole("link", { name: /Pay \$4\.00/ }));
    paid = true;
    await userEvent.click(screen.getByRole("button", { name: "Check payment" }));
    await screen.findByRole("heading", { name: /Analyzing BTC/ });
  });
});

describe("simulated fallback is per run", () => {
  it("keeps the asset's live feed for the next analysis", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ message: "down" }, 503)));
    const App = await loadApp();
    render(<App pace={0} />);
    await userEvent.click(screen.getByRole("button", { name: "Continue to free preview" }));
    await userEvent.click(screen.getByRole("button", { name: "Run free preview" }));
    await screen.findByRole("button", { name: "Preview with simulated prices" });
    await userEvent.click(screen.getByRole("button", { name: "Preview with simulated prices" }));
    await screen.findByRole("button", { name: "Download PDF report" }, { timeout: 4000 });
    expect(screen.getByText("Simulated data, not market prices")).toBeTruthy();
    await userEvent.click(screen.getByRole("link", { name: "New analysis" }));
    expect(document.querySelector(".selected-asset")!.textContent).toMatch(/Crypto · Live data/);
    await userEvent.click(screen.getByRole("button", { name: "Continue to free preview" }));
    expect(screen.getByText(/Live daily candles and order book from Coinbase Exchange/)).toBeTruthy();
    expect(screen.queryByText(/No keyless live feed/)).toBeNull();
  });
});

describe("asset search", () => {
  it("scrolls the keyboard-active option into view and keeps focus in the field", async () => {
    const App = await loadApp();
    render(<App pace={0} />);
    const input = screen.getByRole("combobox");
    await userEvent.clear(input);
    await userEvent.type(input, "S");
    const spy = Element.prototype.scrollIntoView as ReturnType<typeof vi.fn>;
    spy.mockClear();
    for (let i = 0; i < 7; i++) await userEvent.keyboard("{ArrowDown}");
    const activeId = input.getAttribute("aria-activedescendant")!;
    const active = document.getElementById(activeId)!;
    expect(spy.mock.instances).toContain(active);
    expect(spy).toHaveBeenLastCalledWith({ block: "nearest", inline: "nearest" });
    expect(document.activeElement).toBe(input);
  });

  it("resolves BTC/EUR against the Coinbase product catalog", async () => {
    const fetchMock = vi.fn(async (url: string) =>
      url.endsWith("/products/BTC-EUR")
        ? json({ id: "BTC-EUR", base_currency: "BTC", quote_currency: "EUR", status: "online", trading_disabled: false })
        : json({ message: "NotFound" }, 404));
    vi.stubGlobal("fetch", fetchMock);
    const App = await loadApp();
    render(<App pace={0} />);
    const input = screen.getByRole("combobox");
    await userEvent.clear(input);
    await userEvent.type(input, "BTC/EUR");
    const opt = await screen.findByRole("option", { name: /Bitcoin \/ Euro/ }, { timeout: 2000 });
    expect(opt.textContent).toMatch(/Crypto · Live data/);
    await userEvent.click(opt);
    await userEvent.click(screen.getByRole("button", { name: "Continue to free preview" }));
    expect(screen.getByText(/Live daily candles and order book from Coinbase Exchange/)).toBeTruthy();
    expect(screen.getByText(/Bitcoin \/ Euro/)).toBeTruthy();
    expect(screen.queryByText(/No keyless live feed/)).toBeNull();
  });
});

describe("report", () => {
  it("names the engine per agent, lists dated events and lets a tap select a bar", async () => {
    const { analyse } = await import("../analysis/orchestrator");
    const { loadMarketData } = await import("../data/providers");
    const { Report } = await import("./Report");
    const data = await loadMarketData({ symbol: "AAPL", name: "Apple Inc.", assetClass: "Stock", feed: "none" }, { mode: "simulated" });
    const report = await analyse(data, "medium");
    render(<Report report={report} onNew={() => {}} />);
    expect(screen.getAllByText(/rule-based quantitative model run in your browser/).length).toBe(10);
    expect(screen.getByText("Scheduled dates")).toBeTruthy();
    expect(screen.getAllByRole("link", { name: /Bureau of Labor Statistics|Federal Reserve/ }).length).toBeGreaterThan(0);
    expect(screen.getByText("Events to watch")).toBeTruthy();

    const svg = document.querySelector(".chart-box svg") as SVGSVGElement;
    svg.getBoundingClientRect = () => ({ left: 0, top: 0, width: 800, height: 380, right: 800, bottom: 380, x: 0, y: 0, toJSON() {} }) as DOMRect;
    const readout = document.querySelector(".readout")!;
    const before = readout.textContent;
    await act(async () => {
      fireEvent.pointerDown(svg, { pointerType: "touch", clientX: 200, clientY: 100 });
      fireEvent.pointerLeave(svg, { pointerType: "touch" });
    });
    expect(readout.textContent).not.toBe(before);
  });
});
