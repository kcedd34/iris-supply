import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PromiseOdds, ActivityLog, CoveredBuying, Truck, TrucksSim } from "../src/api/types";
import { ActivityPage } from "../src/pages/Activity";
import { WhatIfPage } from "../src/pages/WhatIf";
import { renderWithApp } from "./render";

const totals = { lines: 618, coveredLines: 357, orders: 350, coveredOrders: 271, baskets: 618, coveredBaskets: 357, value: 31364, coveredValue: 16961 };

function serve(routes: Record<string, unknown>) {
  const seen: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    seen.push(url);
    const hit = Object.entries(routes).find(([path]) => url.includes(path));
    return new Response(JSON.stringify(hit ? hit[1] : {}), { status: 200 });
  }));
  return seen;
}
afterEach(() => vi.unstubAllGlobals());

const truck = (over: Partial<Truck> = {}): Truck => ({
  shipment: "d9882c88-e199", label: "Shipment d9882c88", supplier: "SUP-0003", supplierName: "Cocoa Ridge Chocolatiers", eta: "2026-12-08", daysLate: 3,
  parts: [{ item: "PART001", quantity: 440 }, { item: "PART002", quantity: 370 }], gainOrders: 138, gainLines: 167, gainValue: 9663.33, displacedLines: 21, ...over,
});
const trucks = (over: Partial<TrucksSim> = {}): TrucksSim => ({
  asOf: "2026-12-11 09:00:00", policy: { minShelfDays: 21, horizonDays: 21 }, baseline: totals, tried: 110, helpful: 45,
  trucks: [truck(), truck({ shipment: "a4d7b9fc-95b6", supplierName: "Golden Oven Bakery", daysLate: 0, eta: "2026-12-13", gainOrders: 130, gainValue: 9318.41, displacedLines: 0 })],
  note: "Each shipment is tested alone.", ...over,
});

describe("which truck first", () => {
  it("names the supplier to call first and ranks the shipments", async () => {
    serve({ "/meta": { asOf: "2026-12-11 09:00:00" }, "/simulate/trucks": trucks() });
    renderWithApp(<WhatIfPage />, "/whatif?tab=trucks");
    expect(await screen.findByTestId("trucks-headline")).toHaveTextContent("Call Cocoa Ridge Chocolatiers first");
    expect(screen.getByTestId("trucks-headline")).toHaveTextContent("138 more orders ship, worth $9,663");
    expect(screen.getByTestId("trucks-headline")).toHaveTextContent("45 of the 110 shipments");
    const rows = screen.getAllByTestId("truck-row");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("3 days late");
    expect(rows[0]).toHaveTextContent("440 PART001, 370 PART002");
    expect(rows[1]).toHaveTextContent("None");
    expect(rows[1]).not.toHaveTextContent("late");
  });

  it("says so when no shipment frees an order", async () => {
    serve({ "/meta": { asOf: "2026-12-11" }, "/simulate/trucks": trucks({ trucks: [], helpful: 0 }) });
    renderWithApp(<WhatIfPage />, "/whatif?tab=trucks");
    expect(await screen.findByTestId("trucks-headline")).toHaveTextContent("No shipment on the road would free another order");
    expect(screen.queryByTestId("truck-row")).toBeNull();
  });

  it("asks again when the shelf-life rule changes", async () => {
    const seen = serve({ "/meta": { asOf: "2026-12-11" }, "/simulate/trucks": trucks() });
    renderWithApp(<WhatIfPage />, "/whatif?tab=trucks");
    await screen.findByTestId("trucks-headline");
    await userEvent.click(screen.getByRole("button", { name: /increase/i }));
    await waitFor(() => expect(seen.some((u) => u.includes("/simulate/trucks") && u.includes("minDays=28"))).toBe(true));
  });
});

const buying = (over: Partial<CoveredBuying> = {}): CoveredBuying => ({
  asOf: "2026-12-11 09:00:00", policy: { minShelfDays: 21, horizonDays: 21, stressShelfDays: 28 }, summary: { parts: 2, lines: 41, units: 12000, value: 105806.5, safeParts: 1, safeValue: 58352.5 },
  bySupplier: [{ supplier: "SUP-0004", supplierName: "Harvest Hollow Nut Co.", lines: 30, units: 9000, value: 70000, parts: 2 }],
  parts: [
    { item: "PART007", name: "Hot Cocoa Mix", demand: 231, onHand: 14468, onTheRoad: 2695, surplus: 14237, reason: "The stock on hand covers the open orders with 14,237 units to spare.",
      lines: 26, units: 8000, value: 58352.5, safe: true, stressOnHand: 14000, purchaseLines: [{ line: "l1", order: "1938d61f-8593", supplier: "SUP-0004", supplierName: "Harvest Hollow Nut Co.", units: 440, value: 5280, due: "2027-01-19" }] },
    { item: "PART013", name: "Ribbon", demand: 146, onHand: 2040, onTheRoad: 0, surplus: 1894, reason: "The stock on hand covers the open orders with 1,894 units to spare.",
      lines: 15, units: 4000, value: 47454, safe: false, stressOnHand: 100, purchaseLines: [] },
  ], note: "Nothing is cancelled or written to SCO.", ...over,
});

describe("stop buying", () => {
  it("marks what survives a stricter shelf-life rule and lists who to call", async () => {
    serve({ "/meta": { asOf: "2026-12-11" }, "/purchasing/covered": buying() });
    renderWithApp(<WhatIfPage />, "/whatif?tab=buying");
    await screen.findByTestId("buying-headline");
    const stress = screen.getAllByTestId("buying-stress");
    expect(stress[0]).toHaveTextContent("Safe to stop.");
    expect(stress[1]).toHaveTextContent("Borderline.");
    expect(screen.getByTestId("callsheet-row")).toHaveTextContent("Harvest Hollow Nut Co.");
    expect(screen.getByText(/1 of 2 parts are safe to stop/)).toBeInTheDocument();
  });

  it("totals what can wait and explains each part", async () => {
    serve({ "/meta": { asOf: "2026-12-11" }, "/purchasing/covered": buying() });
    renderWithApp(<WhatIfPage />, "/whatif?tab=buying");
    expect(await screen.findByTestId("buying-headline")).toHaveTextContent("2 parts, and 41 purchase lines worth $105,807 have not shipped");
    expect(screen.getByText("Hot Cocoa Mix (PART007)")).toBeInTheDocument();
    expect(screen.getAllByTestId("buying-reason")[0]).toHaveTextContent("14,468 on hand against 231 needed; 2,695 more are on the road");
    expect(screen.getAllByTestId("buying-reason")[1]).not.toHaveTextContent("on the road");
    expect(screen.getAllByText("Harvest Hollow Nut Co.")).toHaveLength(2);
  });

  it("says every part is still needed when nothing is covered", async () => {
    serve({ "/meta": { asOf: "2026-12-11" }, "/purchasing/covered": buying({ parts: [], summary: { parts: 0, lines: 0, units: 0, value: 0, safeParts: 0, safeValue: 0 }, bySupplier: [] }) });
    renderWithApp(<WhatIfPage />, "/whatif?tab=buying");
    expect(await screen.findByTestId("buying-headline")).toHaveTextContent("is still needed by the orders of the next 21 days");
  });

  it("looks further ahead when asked", async () => {
    const seen = serve({ "/meta": { asOf: "2026-12-11" }, "/purchasing/covered": buying() });
    renderWithApp(<WhatIfPage />, "/whatif?tab=buying");
    await screen.findByTestId("buying-headline");
    await userEvent.click(screen.getAllByRole("button", { name: /increase/i })[0]);
    await waitFor(() => expect(seen.some((u) => u.includes("/purchasing/covered") && u.includes("horizonDays=28"))).toBe(true));
  });
});

const log = (over: Partial<ActivityLog> = {}): ActivityLog => ({
  entries: [
    { at: "2026-12-18T15:49:36Z", user: "demo", kind: "done", uid: "RD-1", title: "Call North Pole Confections", value: 4200, category: "Supplier", before: { open: 5, value: 9000 }, after: { open: 4, value: 4800 } },
    { at: "2026-12-18T15:40:00Z", user: "guest", kind: "tracked", uid: "RD-2", title: "Pack the candy cane baskets", value: 0, category: null, before: { open: 4, value: 4800 }, after: { open: 5, value: 4800 } },
  ],
  total: 2, summary: { done: 1, value: 4200, tracked: 1, reopened: 0 }, note: "The last changes made from RushDesk.", ...over,
});

describe("activity", () => {
  it("lists who did what with the open list before and after", async () => {
    serve({ "/activity": log() });
    renderWithApp(<ActivityPage />, "/activity");
    const rows = await screen.findAllByTestId("activity-row");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("demo");
    expect(rows[0]).toHaveTextContent("Done");
    expect(rows[0]).toHaveTextContent("Call North Pole Confections");
    expect(rows[0]).toHaveTextContent("5 → 4 open");
    expect(rows[0]).toHaveTextContent("$9,000 → $4,800 (-$4,200)");
    expect(rows[1]).toHaveTextContent("Tracked");
    expect(rows[1]).toHaveTextContent("4 → 5 open");
    expect(screen.getByText("$4,200 off the list")).toBeInTheDocument();
  });

  it("invites the first change when the log is empty", async () => {
    serve({ "/activity": log({ entries: [], total: 0, summary: { done: 0, value: 0, tracked: 0, reopened: 0 } }) });
    renderWithApp(<ActivityPage />, "/activity");
    expect(await screen.findByText("Nothing has changed yet")).toBeInTheDocument();
  });

  it("says how many entries are older than the page", async () => {
    serve({ "/activity": log({ total: 120 }) });
    renderWithApp(<ActivityPage />, "/activity");
    expect(await screen.findByText(/2 entries of 120, newest first/)).toBeInTheDocument();
  });
});

const odds = (over: Partial<PromiseOdds> = {}): PromiseOdds => ({
  asOf: "2026-12-14 08:00:00", item: "PROD007", name: "Winter Wonderland Grand Basket", quantity: 1000, by: "2026-12-18", oddsPct: 84, verdict: "likely",
  onPlan: true, trials: 80, ordersAhead: 12, limiting: [{ item: "PART001", name: "Candy Canes (12 ct)", sharePct: 16 }],
  ladder: [{ quantity: 500, oddsPct: 100, onPlan: true }, { quantity: 1000, oddsPct: 84, onPlan: true }, { quantity: 1250, oddsPct: 0, onPlan: false }],
  biggestSafe: 1000, policy: { minShelfDays: 21 }, note: "Nothing is written to SCO.", ...over,
});

describe("can we promise it", () => {
  it("says the odds, what holds the request back and what other quantities would do", async () => {
    const seen = serve({ "/meta": { asOf: "2026-12-14" }, "/items": { items: [{ id: "PROD007", name: "Winter Wonderland Grand Basket", family: null, type: "Product" }] }, "/simulate/promise": odds() });
    renderWithApp(<WhatIfPage />, "/whatif?tab=promise");
    const head = await screen.findByTestId("promise-headline");
    expect(head).toHaveTextContent("84% odds of shipping 1,000 Winter Wonderland Grand Basket");
    expect(head).toHaveTextContent("Held back by Candy Canes (12 ct) (16% of runs)");
    expect(head).toHaveTextContent("On the shipment dates as estimated, it can be done.");
    expect(screen.getAllByTestId("ladder-row")).toHaveLength(3);
    expect(screen.getByText("Safe quantity").closest("div")).toHaveTextContent("1,000");
    expect(seen.some((u) => u.includes("/simulate/promise"))).toBe(true);
  });

  it("warns when even the estimated dates cannot cover it", async () => {
    serve({ "/meta": { asOf: "2026-12-14" }, "/items": { items: [] }, "/simulate/promise": odds({ oddsPct: 0, verdict: "unlikely", onPlan: false, limiting: [], biggestSafe: null }) });
    renderWithApp(<WhatIfPage />, "/whatif?tab=promise");
    expect(await screen.findByTestId("promise-headline")).toHaveTextContent("Even on the estimated shipment dates, it cannot be done.");
    expect(screen.getByText("None tried")).toBeInTheDocument();
  });
});
