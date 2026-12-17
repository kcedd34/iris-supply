import type { Brief, FeedStatus } from "../api/types";
import { count, money, pct } from "./format";

export interface Explained { id: string; label: string; text: string }

/** What each number at the top of the brief means and which counts it comes from. Plain text, no formulas. */
export function howComputed(data: Brief, feed?: FeedStatus): Explained[] {
  const delivered = data.suppliers.reduce((n, s) => n + s.deliveries, 0);
  const onTime = data.suppliers.reduce((n, s) => n + s.onTime, 0);
  const share = delivered ? pct((100 * onTime) / delivered) : "no data";
  const weather = !feed || feed.status === "ok"
    ? "Hourly relative humidity for the warehouse. A damp spell is six hours or more at or above the limit, and the peak is its highest hour in the next 72 hours."
    : `Hourly relative humidity for the warehouse. ${feed.message}`;
  return [
    { id: "ontime", label: "Deliveries on time",
      text: `${count(onTime)} of ${count(delivered)} delivered shipments (${share}) reached the dock on or before the requested date of their purchase order, compared by calendar day.` },
    { id: "expiring", label: "Stock expired or expiring",
      text: `${count(data.expiring.expiredUnits)} units are expired and ${count(data.expiring.expiringUnits)} expire within ${data.expiring.withinDays} days, ${pct(data.expiring.percentAtRisk)} of the units on the shelf. A lot needs ${data.expiring.withinDays} days left on its ship day to be packed.` },
    { id: "late", label: "Late store orders",
      text: `${count(data.sales.promisedLate)} open orders are promised after the date the store asked for, or are already past it. They are worth ${money(data.sales.promisedLateValue)} and ${count(data.sales.lateOverWeek)} are a week or more late.` },
    { id: "humidity", label: "Peak humidity ahead", text: weather },
    { id: "revenue", label: "Revenue at risk",
      text: `For each basket due in the next ${data.readiness.horizonDays} days, the baskets that cannot be packed from the stock on the racks, times the basket's average price. It adds up to ${money(data.readiness.revenueAtRisk)}.` },
  ];
}
