import type { Asset } from "./types";

/**
 * Scheduled macro events copied from the publishers' official calendars on
 * 5 Dec 2026. Times are converted from US Eastern time to UTC (EST until
 * 14 Mar 2027, EDT after). Each record keeps its source so the report can
 * cite it. Company earnings dates are not included: no keyless, attributable
 * earnings calendar is available to a static site.
 */
export interface CalendarEvent {
  title: string;
  /** ISO 8601 UTC timestamp of the release or decision. */
  at: string;
  source: string;
  url: string;
  /** Applies to instruments priced in or sensitive to US dollar rates and risk appetite. */
  scope: "us-macro";
  note?: string;
}

export const CALENDAR_RETRIEVED = "2026-12-05";

const FED = { source: "Federal Reserve, FOMC meeting calendar", url: "https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm" };
const CPI = { source: "US Bureau of Labor Statistics, CPI release schedule", url: "https://www.bls.gov/schedule/news_release/cpi.htm" };
const JOBS = { source: "US Bureau of Labor Statistics, Employment Situation schedule", url: "https://www.bls.gov/schedule/news_release/empsit.htm" };

const fomc = (at: string, tentative = false): CalendarEvent => ({
  title: "FOMC rate decision", at, ...FED, scope: "us-macro",
  note: tentative ? "Statement day of a two-day meeting. The Fed lists 2027 dates as tentative." : "Statement day of a two-day meeting.",
});
const cpi = (at: string, month: string): CalendarEvent => ({ title: `US CPI for ${month}`, at, ...CPI, scope: "us-macro" });
const jobs = (at: string, month: string): CalendarEvent => ({ title: `US payrolls (Employment Situation) for ${month}`, at, ...JOBS, scope: "us-macro" });

export const CALENDAR: CalendarEvent[] = [
  fomc("2026-12-09T19:00:00Z"),
  cpi("2026-12-10T13:30:00Z", "November 2026"),
  jobs("2027-01-08T13:30:00Z", "December 2026"),
  cpi("2027-01-13T13:30:00Z", "December 2026"),
  fomc("2027-01-27T19:00:00Z", true),
  jobs("2027-02-05T13:30:00Z", "January 2027"),
  cpi("2027-02-11T13:30:00Z", "January 2027"),
  jobs("2027-03-05T13:30:00Z", "February 2027"),
  cpi("2027-03-10T13:30:00Z", "February 2027"),
  fomc("2027-03-17T18:00:00Z", true),
  jobs("2027-04-02T12:30:00Z", "March 2027"),
  cpi("2027-04-13T12:30:00Z", "March 2027"),
  fomc("2027-04-28T18:00:00Z", true),
  jobs("2027-05-07T12:30:00Z", "April 2027"),
  cpi("2027-05-12T12:30:00Z", "April 2027"),
  jobs("2027-06-04T12:30:00Z", "May 2027"),
  fomc("2027-06-09T18:00:00Z", true),
  cpi("2027-06-10T12:30:00Z", "May 2027"),
  jobs("2027-07-02T12:30:00Z", "June 2027"),
  cpi("2027-07-14T12:30:00Z", "June 2027"),
  fomc("2027-07-28T18:00:00Z", true),
  jobs("2027-08-06T12:30:00Z", "July 2027"),
  cpi("2027-08-11T12:30:00Z", "July 2027"),
  jobs("2027-09-03T12:30:00Z", "August 2027"),
  cpi("2027-09-14T12:30:00Z", "August 2027"),
  fomc("2027-09-15T18:00:00Z", true),
];

/** Last date the embedded calendar covers. Windows past it are flagged as partial. */
export const CALENDAR_COVERS_UNTIL = "2027-09-15";

/** Whether US macro releases are relevant to this instrument. */
export function usMacroApplies(asset: Asset): boolean {
  if (asset.assetClass === "Forex") return asset.symbol.includes("USD");
  if (asset.assetClass === "Crypto") return true; // trades with US rates and risk appetite
  return asset.assetClass !== "Other";
}

/** Dated events for the asset between `fromMs` and `fromMs + days`, sorted by date. */
export function eventsFor(asset: Asset, fromMs: number, days: number): CalendarEvent[] {
  if (!usMacroApplies(asset)) return [];
  const end = fromMs + days * 86400_000;
  return CALENDAR.filter((e) => {
    const t = Date.parse(e.at);
    return t >= fromMs && t <= end;
  }).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}
