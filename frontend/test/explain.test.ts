import { describe, expect, it } from "vitest";
import { howComputed } from "../src/lib/explain";
import { brief } from "./fixtures";

const byId = (id: string, feed?: Parameters<typeof howComputed>[1]) => howComputed(brief(), feed).find((e) => e.id === id)!.text;

describe("how the headline numbers are computed", () => {
  it("explains every number at the top of the brief", () => {
    expect(howComputed(brief()).map((e) => e.id)).toEqual(["ontime", "expiring", "late", "humidity", "revenue"]);
  });

  it("states the on-time count behind the percentage", () => {
    const data = brief();
    const delivered = data.suppliers.reduce((n, s) => n + s.deliveries, 0);
    const onTime = data.suppliers.reduce((n, s) => n + s.onTime, 0);
    const text = byId("ontime");
    expect(text).toContain(`${onTime.toLocaleString("en-US")} of ${delivered.toLocaleString("en-US")} delivered shipments`);
    expect(text).toContain("on or before the requested date");
  });

  it("gives the shipping window and the share of stock at risk", () => {
    const text = byId("expiring");
    expect(text).toContain("5 units are expired");
    expect(text).toContain("49 expire within 21 days");
    expect(text).toContain("54%");
  });

  it("counts late orders with their value", () => {
    const text = byId("late");
    expect(text).toContain("516 open orders");
    expect(text).toContain("$53,339");
    expect(text).toContain("257 are a week or more late");
  });

  it("sums the revenue at risk over the horizon", () => {
    expect(byId("revenue")).toContain("next 14 days");
    expect(byId("revenue")).toContain("$3,240");
  });

  it("says why the humidity number cannot be trusted when the feed is behind", () => {
    const feed = { status: "stale" as const, latest: "2026-12-11 02:00:00", hoursBehind: 7, source: "Open-Meteo", readings: 10, message: "The newest reading is 7 hours old." };
    expect(byId("humidity", feed)).toContain("The newest reading is 7 hours old.");
    expect(byId("humidity")).toContain("six hours or more");
  });
});
