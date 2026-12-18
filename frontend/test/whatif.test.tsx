import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { render } from "@testing-library/react";
import { ErrorBars, fill } from "../src/charts/ErrorBars";
import { addDays, WhatIfPage } from "../src/pages/WhatIf";
import { ProductionPage } from "../src/pages/Production";
import type { DelaySim, HoldSim, ProductionStats, ReceiptSim, Shortage } from "../src/api/types";
import { ApiPage } from "../src/pages/Api";
import { renderWithApp } from "./render";

const totals = { lines: 618, coveredLines: 357, orders: 350, coveredOrders: 271, baskets: 618, coveredBaskets: 357, value: 31364, coveredValue: 16961 };

const receipt = (over: Partial<ReceiptSim> = {}): ReceiptSim => ({
  asOf: "2026-12-11 09:00:00", item: { id: "PART001", name: "Candy Canes (12 ct)", family: "Peppermint", type: "Part" },
  policy: { minShelfDays: 21, horizonDays: 21, includeInbound: false },
  receipt: { item: "PART001", quantity: 500, arrives: "2026-12-14", expires: "2027-03-01" },
  verdict: { usable: true, boundary: false, usableFrom: "2026-12-14", usableUntil: "2027-02-08", reason: "It can be shipped from 2026-12-14 until 2027-02-08." },
  usedUnits: 281, unusedUnits: 219, before: totals, after: { ...totals, coveredOrders: 311, coveredValue: 25485 },
  gain: { orders: 119, lines: 144, value: 8524 },
  gained: [{ order: "03abd930-aaaa", customer: "Main Street Market", basket: "PROD007", quantity: 1, shipBy: "2026-12-14", value: 90 }], gainedCount: 165,
  lost: [], lostCount: 0, stillBlocked: { lines: 117, byPart: [{ item: "PART004", lines: 68 }] },
  minimum: { units: 300, saved: 200, lines: 144 },
  receiptId: "RCT-0C264B74AD", note: "A read-only simulation.", ...over,
});

const delay = (over: Partial<DelaySim> = {}): DelaySim => ({
  asOf: "2026-12-11 09:00:00", policy: { minShelfDays: 21, horizonDays: 21 }, baseline: { ...totals, coveredOrders: 350, coveredLines: 618 },
  delays: [0, 1, 7],
  overview: [{ supplier: "SUP-0001", name: "North Pole Confections", shipmentsOnTheRoad: 13, unitsOnTheRoad: 4794, lostLinesAtMax: 0, lostValueAtMax: 0, firstBreakDays: null }],
  scope: { supplier: null, name: "All suppliers" }, firstBreakDays: 1,
  curve: [
    { delayDays: 0, coveredLines: 618, coveredValue: 31364, coveredBaskets: 618, lostLines: 0, lostValue: 0, lostOrders: 0, broken: [] },
    { delayDays: 1, coveredLines: 608, coveredValue: 30864, coveredBaskets: 608, lostLines: 10, lostValue: 500, lostOrders: 9, broken: [] },
    { delayDays: 7, coveredLines: 562, coveredValue: 28620, coveredBaskets: 562, lostLines: 56, lostValue: 2744, lostOrders: 47, broken: [] },
  ], ...over,
});

const source = (over = {}) => ({
  supplier: "SUP-0006", name: "Ribbon & Box Packaging", shipments: 33, units: 8410, onTimePct: 100, leadDaysTypical: 5, leadDaysSlow: 8,
  arrivesTypical: "2026-12-16", arrivesSlow: "2026-12-19", recoverLines: 18, recoverUnits: 18, recoverValue: 884.82, recoverLinesSlow: 0, ...over,
});
const shortage = (over: Partial<Shortage> = {}): Shortage => ({
  asOf: "2026-12-11 09:00:00", policy: { minShelfDays: 21, horizonDays: 21 }, slipDays: 7, plan: totals,
  blockedLines: 56, blockedValue: 2744.44,
  parts: [{ item: "PART001", name: "Candy Canes (12 ct)", unitsShort: 94, lines: 56, value: 2744.44, freesAlone: 56, valueFreedAlone: 2744.44,
    neededBy: "2026-12-11", latestNeeded: "2026-12-17", daysLeft: 0, sourceCount: 2,
    sources: [source(), source({ supplier: "SUP-0004", name: "Harvest Hollow Nut Co.", onTimePct: 90, recoverLines: 4, recoverValue: 100 })] }],
  note: "Nothing here places an order.", ...over,
});

const holdBase = {
  asOf: "2026-12-11 09:00:00", item: { id: "PART002", name: "Gingerbread Cookies", family: "Baked", type: "Part" },
  policy: { minShelfDays: 21, horizonDays: 21, includeInbound: false }, before: totals, note: "A read-only simulation.",
};
const holdRanking = (over: Partial<HoldSim> = {}): HoldSim => ({
  ...holdBase, candidateCount: 2,
  candidates: [
    { label: "LOT-BC683E3B", lotId: "bc683e3b", units: 1530, expires: "2027-02-01 09:00:00", lostLines: 16, lostOrders: 12, lostValue: 824.84 },
    { label: "LOT-1C9129BD", lotId: "1c9129bd", units: 1560, expires: "2027-03-01 09:00:00", lostLines: 0, lostOrders: 0, lostValue: 0 },
  ], ...over,
});
const holdLot = (over: Partial<HoldSim> = {}): HoldSim => ({
  ...holdBase, lot: { label: "LOT-BC683E3B", lotId: "bc683e3b", units: 1530, expires: "2027-02-01 09:00:00" },
  after: { ...totals, coveredOrders: 259, coveredValue: 16136 }, loss: { orders: 12, lines: 16, value: 824.84 },
  lost: [{ order: "03abd930-aaaa", customer: "Main Street Market", basket: "PROD007", quantity: 1, shipBy: "2026-12-14", value: 90 }],
  lostCount: 21, gainedCount: 5, stillBlocked: { lines: 133, byPart: [] }, ...over,
});

const stats = (over: Partial<ProductionStats> = {}): ProductionStats => ({
  hours: 168, bucket: "day", serverTime: "2026-12-12 14:00:00", truncated: false, note: "Counts come from the event log.", problems: [],
  production: { name: "SC.Core.BP.SCDefaultProduction", state: "running" },
  totals: { errors: 4, warnings: 6, alerts: 0, asserts: 0, failedMessages: 2, logged: 10 },
  buckets: [{ t: "2026-12-11", errors: 4, warnings: 6, alerts: 0 }],
  items: [
    { name: "RushDesk.OpenMeteoOperation", className: "RushDesk.Integration.OpenMeteoOperation", enabled: 1, category: "", errors: 4, warnings: 1, alerts: 0, failedMessages: 0, lastEvent: "2026-12-11 20:49:42", lastText: "x" },
    { name: "RushDesk.WeatherService", className: "RushDesk.Integration.WeatherService", enabled: 1, category: "", errors: 0, warnings: 0, alerts: 0, failedMessages: 0, lastEvent: "", lastText: "" },
  ],
  messages: [{ type: "Error", text: "Unable to open TCP/IP socket", count: 2, last: "2026-12-11 19:50:00" }], ...over,
});

function serve(routes: Record<string, unknown>) {
  const seen: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    seen.push(url);
    const hit = Object.entries(routes).find(([path]) => url.includes(path));
    const body = hit ? hit[1] : {};
    return new Response(JSON.stringify(body), { status: 200 });
  }));
  return seen;
}

afterEach(() => vi.unstubAllGlobals());

describe("date helper", () => {
  it("adds days across month and year ends", () => {
    expect(addDays("2026-12-11", 3)).toBe("2026-12-14");
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
  });
});

describe("error chart", () => {
  it("fills quiet days with zeros up to the server time", () => {
    const points = fill([{ t: "2026-12-11", errors: 4, warnings: 1, alerts: 0 }], "2026-12-12 14:00:00", 72, "day");
    expect(points.map((p) => p.t)).toEqual(["2026-12-10", "2026-12-11", "2026-12-12"]);
    expect(points.map((p) => p.errors)).toEqual([0, 4, 0]);
  });

  it("buckets short windows by the hour", () => {
    const points = fill([{ t: "2026-12-12 13", errors: 1, warnings: 0, alerts: 0 }], "2026-12-12 14:20:00", 3, "hour");
    expect(points.map((p) => p.t)).toEqual(["2026-12-12 12", "2026-12-12 13", "2026-12-12 14"]);
    expect(points[1].errors).toBe(1);
  });

  it("describes itself for screen readers", () => {
    render(<ErrorBars points={[{ t: "2026-12-11", errors: 4, warnings: 6, alerts: 0 }]} bucket="day" />);
    expect(screen.getByRole("img")).toHaveAttribute("aria-label", "10 problem events logged, per day");
  });
});

describe("what-if page", () => {
  it("shows the verdict, the gain and the next bottleneck of a receipt", async () => {
    const seen = serve({ "/meta": { asOf: "2026-12-11 09:00:00" }, "/items": { items: [{ id: "PART001", name: "Candy Canes (12 ct)", family: null, type: "Part" }] }, "/simulate/receipt": receipt() });
    renderWithApp(<WhatIfPage />, "/whatif");
    expect(await screen.findByTestId("verdict")).toHaveTextContent("shipped from 2026-12-14");
    expect(screen.getByText("271 → 311")).toBeInTheDocument();
    expect(screen.getByText("119 more orders")).toBeInTheDocument();
    expect(screen.getByText("68 lines waiting")).toBeInTheDocument();
    expect(screen.getByText("RCT-0C264B74AD")).toBeInTheDocument();
    expect(seen.some((u) => u.includes("item=PART001") && u.includes("arrives=2026-12-14"))).toBe(true);
  });

  it("tells how few units cover the same lines and tests that quantity", async () => {
    const seen = serve({ "/meta": { asOf: "2026-12-11 09:00:00" }, "/items": { items: [] }, "/simulate/receipt": receipt() });
    renderWithApp(<WhatIfPage />, "/whatif");
    expect(await screen.findByTestId("minimum")).toHaveTextContent("Only 300 of 500 units are needed to cover the same 144 order lines. Pick these first; 200 can wait.");
    await userEvent.click(screen.getByRole("button", { name: "Test 300" }));
    await waitFor(() => expect(seen.some((u) => u.includes("/simulate/receipt") && u.includes("qty=300"))).toBe(true));
  });

  it("says when every unit is needed", async () => {
    serve({ "/meta": { asOf: "2026-12-11 09:00:00" }, "/items": { items: [] }, "/simulate/receipt": receipt({ minimum: { units: 500, saved: 0, lines: 144 } }) });
    renderWithApp(<WhatIfPage />, "/whatif");
    expect(await screen.findByTestId("minimum")).toHaveTextContent("All 500 units are needed");
    expect(screen.queryByRole("button", { name: /^Test 500/ })).toBeNull();
  });

  it("shows no minimum when the receipt frees nothing", async () => {
    serve({ "/meta": { asOf: "2026-12-11 09:00:00" }, "/items": { items: [] }, "/simulate/receipt": receipt({ minimum: null }) });
    renderWithApp(<WhatIfPage />, "/whatif");
    await screen.findByTestId("verdict");
    expect(screen.queryByTestId("minimum")).toBeNull();
  });

  it("says so when the receipt cannot ship", async () => {
    serve({ "/meta": { asOf: "2026-12-11" }, "/items": { items: [] }, "/simulate/receipt": receipt({ verdict: { usable: false, boundary: false, usableFrom: null, usableUntil: null, reason: "It arrives with 20 days left." }, gain: { orders: 0, lines: 0, value: 0 } }) });
    renderWithApp(<WhatIfPage />, "/whatif");
    expect(await screen.findByText("Hold this receipt: it cannot ship.")).toBeInTheDocument();
    expect(screen.getAllByText("No change").length).toBeGreaterThan(0);
  });

  it("explains an error from the API instead of failing", async () => {
    serve({ "/meta": { asOf: "2026-12-11" }, "/items": { items: [] }, "/simulate/receipt": { error: "bad_request", message: "quantity must be greater than zero" } });
    renderWithApp(<WhatIfPage />, "/whatif");
    expect(await screen.findByText("quantity must be greater than zero")).toBeInTheDocument();
  });

  it("moves the expiry date with the edge-of-the-rule buttons", async () => {
    const seen = serve({ "/meta": { asOf: "2026-12-11 09:00:00" }, "/items": { items: [] }, "/simulate/receipt": receipt() });
    renderWithApp(<WhatIfPage />, "/whatif");
    await screen.findByTestId("verdict");
    await userEvent.click(screen.getByRole("button", { name: "Exactly 21 days left" }));
    await waitFor(() => expect(seen.some((u) => u.includes("expires=2027-01-04"))).toBe(true));
    await userEvent.click(screen.getByRole("button", { name: "20 days left" }));
    await waitFor(() => expect(seen.some((u) => u.includes("expires=2027-01-03"))).toBe(true));
  });

  it("reads the delay curve in plain words", async () => {
    serve({ "/suppliers": { suppliers: [] }, "/simulate/delay": delay() });
    renderWithApp(<WhatIfPage />, "/whatif?tab=delay");
    expect(await screen.findByTestId("delay-headline")).toHaveTextContent("From 1 day late, 9 orders worth $500 can no longer ship on time.");
    expect(screen.getByText("Absorbed by other suppliers")).toBeInTheDocument();
    expect(screen.getByText("47 orders, $2,744")).toBeInTheDocument();
  });

  it("reassures when nothing breaks", async () => {
    serve({ "/suppliers": { suppliers: [] }, "/simulate/delay": delay({ firstBreakDays: null, curve: delay().curve.map((c) => ({ ...c, lostLines: 0, lostValue: 0, lostOrders: 0 })) }) });
    renderWithApp(<WhatIfPage />, "/whatif?tab=delay");
    expect(await screen.findByTestId("delay-headline")).toHaveTextContent("can run 7 days late without stopping an order");
  });
});

describe("fix the shortage", () => {
  it("names the blocked lines, the part and the best supplier", async () => {
    serve({ "/meta": { asOf: "2026-12-11 09:00:00" }, "/shortage": shortage() });
    renderWithApp(<WhatIfPage />, "/whatif?tab=shortage");
    expect(await screen.findByTestId("shortage-headline")).toHaveTextContent("If every shipment on the road runs 7 days late, 56 order lines worth $2,744 cannot ship.");
    expect(screen.getByText("Candy Canes (12 ct) (PART001)")).toBeInTheDocument();
    expect(screen.getByTestId("part-verdict")).toHaveTextContent("An order placed today with Ribbon & Box Packaging arrives about");
    expect(screen.getByTestId("part-verdict")).toHaveTextContent("still covers 18 of these lines ($885)");
    expect(screen.getByText("Harvest Hollow Nut Co.")).toBeInTheDocument();
  });

  it("says so when no supplier is quick enough", async () => {
    const quiet = shortage({ parts: shortage().parts.map((p) => ({ ...p, sources: p.sources.map((s) => ({ ...s, recoverLines: 0, recoverValue: 0 })) })) });
    serve({ "/meta": { asOf: "2026-12-11" }, "/shortage": quiet });
    renderWithApp(<WhatIfPage />, "/whatif?tab=shortage");
    expect(await screen.findByTestId("part-verdict")).toHaveTextContent("No supplier can deliver this part in time");
  });

  it("reassures when nothing is short", async () => {
    serve({ "/meta": { asOf: "2026-12-11" }, "/shortage": shortage({ blockedLines: 0, blockedValue: 0, parts: [], slipDays: 0 }) });
    renderWithApp(<WhatIfPage />, "/whatif?tab=shortage");
    expect(await screen.findByTestId("shortage-headline")).toHaveTextContent("Nothing is short");
  });

  it("admits when a part has no delivery history", async () => {
    serve({ "/meta": { asOf: "2026-12-11" }, "/shortage": shortage({ parts: shortage().parts.map((p) => ({ ...p, sources: [], sourceCount: 0 })) }) });
    renderWithApp(<WhatIfPage />, "/whatif?tab=shortage");
    expect(await screen.findByText(/no history to rank/)).toBeInTheDocument();
  });

  it("sends the chosen supplier's arrival to the receipt simulator", async () => {
    serve({ "/meta": { asOf: "2026-12-11" }, "/shortage": shortage() });
    renderWithApp(<WhatIfPage />, "/whatif?tab=shortage");
    const link = await screen.findByRole("link", { name: "Test a receipt from Ribbon & Box Packaging" });
    expect(link).toHaveAttribute("href", "/whatif?item=PART001&qty=94&arrives=2026-12-16");
  });

  it("asks again when the slip changes", async () => {
    const seen = serve({ "/meta": { asOf: "2026-12-11" }, "/shortage": shortage() });
    renderWithApp(<WhatIfPage />, "/whatif?tab=shortage");
    await screen.findByTestId("shortage-headline");
    await userEvent.click(screen.getAllByRole("button", { name: /Increase|\+/ })[0]);
    await waitFor(() => expect(seen.some((u) => u.includes("slipDays=8"))).toBe(true));
  });
});

describe("receipt prefill", () => {
  it("starts from the part, quantity and arrival in the link", async () => {
    const seen = serve({ "/meta": { asOf: "2026-12-11" }, "/items": { items: [] }, "/simulate/receipt": receipt() });
    renderWithApp(<WhatIfPage />, "/whatif?item=PART004&qty=94&arrives=2026-12-16");
    await waitFor(() => expect(seen.some((u) => u.includes("item=PART004") && u.includes("qty=94") && u.includes("arrives=2026-12-16"))).toBe(true));
  });
});

describe("production page", () => {
  it("lists the hosts, the totals and the frequent messages", async () => {
    serve({ "/production": stats() });
    renderWithApp(<ProductionPage />, "/production");
    expect(await screen.findByText("SC.Core.BP.SCDefaultProduction")).toBeInTheDocument();
    expect(screen.getByText("running")).toBeInTheDocument();
    expect(screen.getByText("Unable to open TCP/IP socket")).toBeInTheDocument();
    expect(screen.getByText("RushDesk.WeatherService")).toBeInTheDocument();
    expect(screen.getByRole("img")).toHaveAttribute("aria-label", "10 problem events logged, per day");
  });

  it("shows a calm empty state when nothing was logged", async () => {
    serve({ "/production": stats({ totals: { errors: 0, warnings: 0, alerts: 0, asserts: 0, failedMessages: 0, logged: 0 }, buckets: [], messages: [] }) });
    renderWithApp(<ProductionPage />, "/production");
    expect(await screen.findByText("Quiet production")).toBeInTheDocument();
    expect(screen.getByText("No problem messages in this window.")).toBeInTheDocument();
  });

  it("asks for the window the user picks", async () => {
    const seen = serve({ "/production": stats() });
    renderWithApp(<ProductionPage />, "/production");
    await screen.findByText("running");
    await userEvent.click(screen.getByRole("button", { name: "24 hours" }));
    await waitFor(() => expect(seen.some((u) => u.includes("hours=24"))).toBe(true));
  });

  it("tells the user when part of the data could not be read", async () => {
    serve({ "/production": stats({ problems: ["Event log: not privileged"] }) });
    renderWithApp(<ProductionPage />, "/production");
    expect(await screen.findByText(/Event log: not privileged/)).toBeInTheDocument();
  });
});


describe("hold a lot", () => {
  it("ranks the lots to inspect by the order value they carry", async () => {
    const seen = serve({ "/items": { items: [{ id: "PART002", name: "Gingerbread Cookies", family: null, type: "Part" }] }, "/simulate/hold": holdRanking() });
    renderWithApp(<WhatIfPage />, "/whatif?tab=hold");
    expect(await screen.findByTestId("hold-headline")).toHaveTextContent("Inspect LOT-BC683E3B first: holding it stops 16 order lines worth $825.");
    const rows = screen.getAllByTestId("hold-row");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("LOT-BC683E3B");
    expect(rows[1]).toHaveTextContent("None");
    expect(seen.some((u) => u.includes("/simulate/hold") && u.includes("item=PART002") && !u.includes("lot="))).toBe(true);
  });

  it("says no lot is critical when other lots cover the orders", async () => {
    serve({ "/items": { items: [] }, "/simulate/hold": holdRanking({ candidates: [{ label: "LOT-A", lotId: "a", units: 5, expires: null, lostLines: 0, lostOrders: 0, lostValue: 0 }], candidateCount: 1 }) });
    renderWithApp(<WhatIfPage />, "/whatif?tab=hold");
    expect(await screen.findByTestId("hold-headline")).toHaveTextContent("Orders do not lean on any single lot");
  });

  it("opens the cost of holding one lot and goes back to the ranking", async () => {
    const seen = serve({ "/items": { items: [] }, "/simulate/hold": holdRanking() });
    renderWithApp(<WhatIfPage />, "/whatif?tab=hold");
    await screen.findByTestId("hold-ranking");
    serve({ "/items": { items: [] }, "/simulate/hold": holdLot() });
    await userEvent.click(screen.getByRole("button", { name: "Hold lot LOT-BC683E3B" }));
    expect(await screen.findByTestId("hold-headline")).toHaveTextContent("Holding LOT-BC683E3B stops 16 order lines worth $825.");
    expect(screen.getByText("271 → 259")).toBeInTheDocument();
    expect(screen.getByText(/5 other lines pick up the stock/)).toBeInTheDocument();
    expect(screen.getByText("Order lines that lose their cover")).toBeInTheDocument();
    expect(seen.length).toBeGreaterThan(0);
    serve({ "/items": { items: [] }, "/simulate/hold": holdRanking() });
    await userEvent.click(screen.getByRole("button", { name: "Back to all lots" }));
    expect(await screen.findByTestId("hold-ranking")).toBeInTheDocument();
  });

  it("says a hold costs nothing when other lots cover the orders", async () => {
    serve({ "/items": { items: [] }, "/simulate/hold": holdLot({ loss: { orders: 0, lines: 0, value: 0 }, lost: [], lostCount: 0, gainedCount: 0, after: totals }) });
    renderWithApp(<WhatIfPage />, "/whatif?tab=hold&lot=LOT-1C9129BD");
    expect(await screen.findByTestId("hold-headline")).toHaveTextContent("costs no order");
  });

  it("explains an unknown lot instead of failing", async () => {
    serve({ "/items": { items: [] }, "/simulate/hold": { error: "lot_not_found", message: "Item PART002 has no lot 'NOPE' in stock." } });
    renderWithApp(<WhatIfPage />, "/whatif?tab=hold&lot=NOPE");
    expect(await screen.findByText("Item PART002 has no lot 'NOPE' in stock.")).toBeInTheDocument();
  });
});

describe("api page", () => {
  const spec = {
    info: { title: "RushDesk API", version: "1.1.0" },
    paths: {
      "/v1/items/{id}/next-lot": { get: { summary: "Next lot", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", example: "PART003" } }, { name: "minDays", in: "query", schema: { type: "integer", default: 21 } }] } },
      "/v1/humidity/refresh": { post: { summary: "Refresh" } },
    },
  };

  it("lists every readable endpoint and leaves out the ones that write", async () => {
    serve({ "/openapi": spec });
    renderWithApp(<ApiPage />, "/api");
    expect(await screen.findByText("/v1/items/{id}/next-lot")).toBeInTheDocument();
    expect(screen.getAllByTestId("endpoint")).toHaveLength(1);
    expect(screen.getByText(/POST \/v1\/humidity\/refresh/)).toBeInTheDocument();
  });

  it("fills the path and query from the form and sends the request", async () => {
    const seen = serve({ "/openapi": spec, "/items/PART003/next-lot": { lot: { lotLabel: "LOT-111F92EF" } } });
    renderWithApp(<ApiPage />, "/api");
    const endpoint = (await screen.findByTestId("endpoint"));
    await userEvent.click(endpoint.querySelector("summary")!);
    expect(endpoint.querySelector("pre")).toHaveTextContent("/api/rushdesk/v1/items/PART003/next-lot?minDays=21");
    await userEvent.click(endpoint.querySelector("button")!);
    expect(await screen.findByLabelText("Response of /v1/items/{id}/next-lot")).toHaveTextContent("LOT-111F92EF");
    expect(seen.some((u) => u.includes("/items/PART003/next-lot") && u.includes("minDays=21"))).toBe(true);
  });
});
