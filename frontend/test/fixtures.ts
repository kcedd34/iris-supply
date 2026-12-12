import type { Brief, Humidity, Meta, NextLot, Supplier, SupplierDetail } from "../src/api/types";

export const meta: Meta = {
  asOf: "2026-12-11 09:00:00", clock: "snapshot", snapshot: "2026-12-11 09:00:00", warehouse: "LOC-WARE-001",
  minShelfDays: 21, weatherMode: "auto",
  humidity: { high: 80, critical: 90, hours: 6, horizonHours: 72 }, onTime: { watch: 90, warning: 80 },
  presets: [
    { id: "snapshot", label: "Friday Dec 11, 09:00", asOf: "2026-12-11 09:00:00", note: "Snapshot" },
    { id: "monday", label: "Monday Dec 14, 08:00", asOf: "2026-12-14 08:00:00", note: "Monday" },
  ],
};

export const supplier = (over: Partial<Supplier> = {}): Supplier => ({
  id: "SUP-0005", name: "Prairie Crunch Snacks", tier: "commodity", deliveries: 263, onTime: 155, late: 108,
  onTimePct: 58.9, avgDaysLate: 1.06, avgLeadDays: 5.3, brokenCommitments: 111, status: "poor", recentDeliveries: 40,
  recentOnTimePct: 67, trend: 8, inTransit: { shipments: 18, projectedLate: 6, value: 48072, worstDays: 9 },
  notShipped: { orders: 12, value: 40142, nextShipBy: "2026-12-09" },
  contact: { name: "Priya Prairie", role: "Operations manager", phone: "717-555-0145", email: "ops@prairiecrunch.example" },
  ...over,
});

export const detail = (): SupplierDetail => ({
  ...supplier(),
  latestLate: [{ shipmentId: "s1", purchaseOrderId: "p1", requested: "2026-12-05", delivered: "2026-12-11", daysLate: 6, orderValue: 4380, missedCommitment: true }],
  weekly: [
    { weekOf: "2026-11-16", deliveries: 20, onTimePct: 55 }, { weekOf: "2026-11-23", deliveries: 30, onTimePct: 60 },
    { weekOf: "2026-11-30", deliveries: 40, onTimePct: 70 },
  ],
  supplies: [{ item: "PART003", name: "Butter Sugar Cookies (12 ct)", lines: 9 }],
});

export const brief = (): Brief => ({
  asOf: "2026-12-11 09:00:00",
  suppliers: [supplier(), supplier({ id: "SUP-0006", name: "Ribbon & Box Packaging", onTimePct: 97.4, status: "good", deliveries: 269, onTime: 262, late: 7 })],
  readiness: {
    horizonDays: 14, revenueAtRisk: 3240, parts: [],
    baskets: [{ item: "PROD007", name: "Winter Wonderland Grand Basket", overdue: 0, next: 71, later: 0, canBuildNow: 35, shortBaskets: 36, limitingPart: "PART001", limitingName: "Candy Canes (12 ct)", limitingShortBy: 0, unitPrice: 90, revenueAtRisk: 3240, ready: false }],
  },
  expiring: { asOf: "2026-12-11 09:00:00", withinDays: 21, totalUnits: 100, expiredUnits: 5, expiringUnits: 49, percentAtRisk: 54, items: [] },
  sales: { open: 520, promisedLate: 516, lateOverWeek: 257, overdue: 91, deliveredLate: 1645, deliveredLateRecent: 1310, delivered: 2950, openValue: 52190, promisedLateValue: 53339, deliveredLatePct: 55.8, lateOrders: [], lateOrderCount: 516 },
  revenue: [], issues: { open: 4, closed: 0, bySeverity: { High: 2, Medium: 2, Low: 0 }, items: [] },
  humidity: [{ start: "2026-12-13 18:00:00", end: "2026-12-15 06:00:00", hours: 37, spanHours: 37, peak: 96, average: 91, peakAt: "2026-12-14 14:00:00", state: "upcoming", startsInHours: 57, severity: 1, urgency: 3, label: "Critical", uid: "HUM-2026121318-LOC-WARE-001", lots: [], highRiskLots: 25, recommendation: "Move cookies to the climate cage.", description: "Humidity will be high" }],
  actions: [
    { id: "call-SUP-0005", kind: "call-supplier", priority: 1, title: "Call Prairie Crunch Snacks", detail: "59% on time.", who: supplier().contact, route: "/suppliers/SUP-0005", valueAtRisk: 15505, valueBasis: "Purchase orders on the road that are projected late", issueUid: "RD-CALL-SUP-0005", issueStatus: null },
    { id: "humidity-x", kind: "humidity", priority: 1, title: "Damp air in 57 h: 96% peak for 37 h", detail: "Move cookies to the climate cage.", who: null, route: "/humidity", valueAtRisk: 43716, valueBasis: "Purchase cost of the lots at high risk in this spell", issueUid: "HUM-2026121318-LOC-WARE-001", issueStatus: "open" },
  ],
  totals: { revenue: 361968, openRevenue: 52190 },
});

export const humidity = (): Humidity => ({
  asOf: "2026-12-11 09:00:00", location: "LOC-WARE-001", readings: 888,
  limits: { high: 80, critical: 90, hours: 6, horizonHours: 72 },
  series: Array.from({ length: 48 }, (_, i) => ({ t: `2026-12-${String(10 + Math.floor(i / 24)).padStart(2, "0")} ${String(i % 24).padStart(2, "0")}:00:00`, rh: 60 + (i % 24), temp: 5, forecast: i > 24 })),
  spells: brief().humidity, zones: [{ zoneId: "ZONE-DOCK", zone: "Dock doors", exposure: 0.85, lots: 16, units: 100, atRiskLots: 12, atRiskUnits: 80, zoneRh: 88.3 }],
});

export const nextLot = (): NextLot => ({
  item: { id: "PART003", name: "Butter Sugar Cookies (12 ct)", family: "Baked", type: "Part" }, asOf: "2026-12-11 09:00:00",
  minShelfDays: 21, shippableFrom: "2027-01-01 09:00:00", lotsInStock: 8, skipped: { expired: 0, tooSoon: 5, empty: 0 },
  lot: { lotId: "111f92ef", lotLabel: "LOT-111F92EF", quantity: 2960, reserved: 0, available: 2960, expires: "2027-01-11 14:26:00", daysLeft: 31.2, state: "eligible", zone: "Aisle B", bay: "B13-3", humidityRisk: "Low" },
  alternatives: [],
});

export type Handler = (url: URL, init?: RequestInit) => unknown | Response;

/** Routes fetch calls by path suffix to canned answers. */
export function mockApi(routes: Record<string, Handler>) {
  const calls: { url: string; method: string }[] = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), "http://localhost");
    calls.push({ url: url.pathname + url.search, method: init?.method ?? "GET" });
    const key = Object.keys(routes).find((k) => url.pathname.endsWith(k));
    if (!key) return new Response(JSON.stringify({ error: "not_mocked", message: url.pathname }), { status: 500 });
    const out = routes[key](url, init);
    if (out instanceof Response) return out;
    return new Response(JSON.stringify(out), { status: 200, headers: { "Content-Type": "application/json" } });
  });
  vi.stubGlobal("fetch", fetchMock);
  return { calls, fetchMock };
}
