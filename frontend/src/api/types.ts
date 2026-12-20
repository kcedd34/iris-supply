export interface Preset { id: string; label: string; asOf: string; note: string }

export interface Meta {
  asOf: string;
  clock: "snapshot" | "live";
  snapshot: string;
  presets: Preset[];
  warehouse: string;
  minShelfDays: number;
  weatherMode: string;
  humidity: { high: number; critical: number; hours: number; horizonHours: number };
  onTime: { watch: number; warning: number };
}

export interface Contact { name: string; role: string; phone: string; email: string }

export type SupplierStatus = "good" | "watch" | "poor" | "unknown";

export interface Supplier {
  id: string;
  name: string;
  tier: string;
  deliveries: number;
  onTime: number;
  late: number;
  onTimePct: number | null;
  avgDaysLate: number;
  avgLeadDays: number;
  brokenCommitments: number;
  status: SupplierStatus;
  recentDeliveries: number;
  recentOnTimePct: number | null;
  trend: number | null;
  inTransit: { shipments: number; projectedLate: number; value: number; worstDays: number };
  notShipped: { orders: number; value: number; nextShipBy: string | null };
  contact: Contact | null;
}

export interface SupplierDetail extends Supplier {
  latestLate: { shipmentId: string; purchaseOrderId: string; requested: string; delivered: string; daysLate: number; orderValue: number; missedCommitment: boolean }[];
  weekly: { weekOf: string; deliveries: number; onTimePct: number }[];
  supplies: { item: string; name: string; lines: number }[];
}

export interface Part {
  item: string; name: string; onHand: number; demand: number; inbound: number; inboundTotal: number;
  state: "ok" | "inbound-dependent" | "short"; coverNowPct: number; nextSupplier: string | null;
  nextArrival: string | null; shortBy: number; coverPct: number; supplier: string | null; family: string | null;
  nextExpiry: string | null;
}

export interface BasketReadiness {
  item: string; name: string; overdue: number; next: number; later: number; canBuildNow: number;
  shortBaskets: number; limitingPart: string | null; limitingName: string | null; limitingShortBy: number;
  unitPrice: number; revenueAtRisk: number; ready: boolean;
}

export interface Readiness { horizonDays: number; baskets: BasketReadiness[]; parts: Part[]; revenueAtRisk: number }

export interface ExpiringItem { item: string; name: string | null; expired: number; expiring: number; lots: number; nextExpiry: string | null }
export interface Expiring {
  asOf: string; withinDays: number; totalUnits: number; expiredUnits: number; expiringUnits: number;
  percentAtRisk: number; items: ExpiringItem[];
}

export interface LateOrder { order: string; customer: string; status: string; requested: string | null; committed: string | null; daysLate: number; value: number; reason: string }
export interface Sales {
  open: number; promisedLate: number; lateOverWeek: number; overdue: number; deliveredLate: number; deliveredLateRecent: number;
  delivered: number; openValue: number; promisedLateValue: number; deliveredLatePct: number | null;
  lateOrders: LateOrder[]; lateOrderCount: number;
}

export interface RevenueRow { item: string; name: string; family: string | null; revenue: number; openRevenue: number; units: number }

export interface LotRef {
  lotId: string; lotLabel: string; quantity: number; reserved: number; available: number; expires: string | null;
  daysLeft: number | null; state: "eligible" | "too-soon" | "expired" | "empty"; zone: string | null; bay: string | null;
  humidityRisk?: "Low" | "Medium" | "High";
}

export interface RiskLot {
  lotId: string; productId: string; productName: string; family: string; quantity: number; expires: string | null;
  zoneId: string; zoneName: string; exposure: number; sensitivity: number; bay: string | null;
  risk: number; label: "High" | "Medium" | "Low"; zoneRh: number;
}

export interface Spell {
  start: string; end: string; hours: number; spanHours: number; peak: number; average: number; peakAt: string;
  state: "active" | "upcoming"; startsInHours: number; severity: number; urgency: number; label: string; uid: string;
  lots: RiskLot[]; highRiskLots: number; recommendation: string; description: string;
}

export interface Action {
  id: string; kind: string; priority: number; title: string; detail: string; who: Contact | null; route: string;
  valueAtRisk: number; valueBasis: string; decideBy?: string; issueUid: string; issueStatus: string | null;
}

export interface IssueRow { uid: string; description: string; severity: number; urgency: number; status: string; category: string | null; source: string | null; data: string | null }
export interface Issues { open: number; closed: number; bySeverity: { High: number; Medium: number; Low: number }; items: IssueRow[] }

export interface Brief {
  asOf: string;
  suppliers: Supplier[];
  readiness: Readiness;
  expiring: Expiring;
  sales: Sales;
  revenue: RevenueRow[];
  issues: Issues;
  humidity: Spell[];
  actions: Action[];
  totals: { revenue: number; openRevenue: number };
}

export interface ItemInfo { id: string; name: string; family: string | null; type: string | null }

export interface NextLot {
  item: ItemInfo; asOf: string; minShelfDays: number; shippableFrom: string; lotsInStock: number;
  skipped: { expired: number; tooSoon: number; empty: number };
  lot?: LotRef; alternatives?: LotRef[]; error?: string; message?: string;
}

export interface ItemLots { item: ItemInfo; asOf: string; minShelfDays: number; lots: LotRef[] }

export interface PickLine {
  item: string; name: string; perBasket: number; needed: number; picked: number; short: number;
  picks: (LotRef & { take: number })[];
}
export interface Pick { basket: ItemInfo; quantity: number; asOf: string; minShelfDays: number; canPack: number; complete: boolean; lines: PickLine[] }

export interface HumidityPoint { t: string; rh: number; temp: number | null; forecast: boolean }
export interface Zone { zoneId: string; zone: string; exposure: number; lots: number; units: number; atRiskLots: number; atRiskUnits: number; zoneRh: number | null }
export interface FeedStatus {
  status: "ok" | "stale" | "empty"; latest: string | null; hoursBehind: number | null; source: string | null; readings: number; message: string;
}
export interface Humidity {
  asOf: string; location: string; readings: number; feed?: FeedStatus;
  limits: { high: number; critical: number; hours: number; horizonHours: number };
  series: HumidityPoint[]; spells: Spell[]; zones: Zone[];
}

export interface KpiValue { label: string; value: number | null; details?: { rawValue: number; baseValue: number } }
export interface Kpi {
  kpiName: string; label?: string; description?: string; expandDimension?: string;
  watchingThreshold?: number; warningThreshold?: number; values?: KpiValue[]; error?: string;
}
export interface RefreshResult { asOf: string; spells: number; created: number; updated: number; closed: number; source: string; readings: number; error?: string }

export interface ApiError { error: string; message: string }

export interface PlanTotals {
  lines: number; coveredLines: number; orders: number; coveredOrders: number; baskets: number; coveredBaskets: number;
  value: number; coveredValue: number;
}
export interface PlanChange { order: string; customer: string; basket: string; quantity: number; shipBy: string; value: number }

export interface ReceiptSim {
  asOf: string; item: ItemInfo; policy: { minShelfDays: number; horizonDays: number; includeInbound: boolean };
  receipt: { item: string; quantity: number; arrives: string; expires: string };
  verdict: { usable: boolean; boundary: boolean; usableFrom: string | null; usableUntil: string | null; reason: string };
  usedUnits: number; unusedUnits: number; before: PlanTotals; after: PlanTotals;
  gain: { orders: number; lines: number; value: number };
  gained: PlanChange[]; gainedCount: number; lost: PlanChange[]; lostCount: number;
  stillBlocked: { lines: number; byPart: { item: string; lines: number }[] };
  minimum: { units: number; saved: number; lines: number } | null;
  receiptId: string; note: string; error?: string; message?: string;
}

export interface HoldCandidate {
  label: string; lotId: string; units: number; expires: string | null; lostLines: number; lostOrders: number; lostValue: number;
}
export interface HoldSim {
  asOf: string; item: ItemInfo; policy: { minShelfDays: number; horizonDays: number; includeInbound: boolean };
  before: PlanTotals; note: string; error?: string; message?: string;
  candidates?: HoldCandidate[]; candidateCount?: number;
  lot?: { label: string; lotId: string; units: number; expires: string | null };
  after?: PlanTotals; loss?: { orders: number; lines: number; value: number };
  lost?: PlanChange[]; lostCount?: number; gainedCount?: number;
  stillBlocked?: { lines: number; byPart: { item: string; lines: number }[] };
}

export interface DelayPoint {
  delayDays: number; coveredLines: number; coveredValue: number; coveredBaskets: number;
  lostLines: number; lostValue: number; lostOrders: number; broken: PlanChange[];
}
export interface DelaySim {
  asOf: string; policy: { minShelfDays: number; horizonDays: number }; baseline: PlanTotals; delays: number[];
  overview: { supplier: string; name: string; shipmentsOnTheRoad: number; unitsOnTheRoad: number; lostLinesAtMax: number; lostValueAtMax: number; firstBreakDays: number | null }[];
  scope: { supplier: string | null; name: string }; firstBreakDays: number | null; curve: DelayPoint[];
  error?: string; message?: string;
}

export interface ShortageSource {
  supplier: string; name: string; shipments: number; units: number; onTimePct: number | null;
  leadDaysTypical: number | null; leadDaysSlow: number | null; arrivesTypical: string | null; arrivesSlow: string | null;
  recoverLines: number; recoverUnits: number; recoverValue: number; recoverLinesSlow: number;
}
export interface ShortagePart {
  item: string; name: string; unitsShort: number; lines: number; value: number; freesAlone: number; valueFreedAlone: number;
  neededBy: string; latestNeeded: string; daysLeft: number; sources: ShortageSource[]; sourceCount: number;
}
export interface Shortage {
  asOf: string; policy: { minShelfDays: number; horizonDays: number }; slipDays: number; plan: PlanTotals;
  blockedLines: number; blockedValue: number; parts: ShortagePart[]; note: string; error?: string; message?: string;
}

export interface ProductionItem {
  name: string; className: string; enabled: number | boolean; category: string; errors: number; warnings: number; alerts: number;
  failedMessages: number; lastEvent: string; lastText: string;
}
export interface ProductionStats {
  hours: number; bucket: "hour" | "day"; serverTime: string; truncated: boolean; note: string; problems: string[];
  production: { name: string; state: string };
  totals: { errors: number; warnings: number; alerts: number; asserts: number; failedMessages: number; logged: number };
  buckets: { t: string; errors: number; warnings: number; alerts: number }[];
  items: ProductionItem[];
  messages: { type: string; text: string; count: number; last: string }[];
}

export interface Truck {
  shipment: string; label: string; supplier: string; supplierName: string; eta: string | null; daysLate: number;
  parts: { item: string; quantity: number }[]; gainOrders: number; gainLines: number; gainValue: number; displacedLines: number;
}
export interface TrucksSim {
  asOf: string; policy: { minShelfDays: number; horizonDays: number }; baseline: PlanTotals;
  tried: number; helpful: number; trucks: Truck[]; note: string;
}

export interface PurchaseLine { line: string; order: string; supplier: string; supplierName: string; units: number; value: number; due: string | null }
export interface CoveredPart {
  item: string; name: string; demand: number; onHand: number; onTheRoad: number; surplus: number; reason: string;
  lines: number; units: number; value: number; purchaseLines: PurchaseLine[];
  safe: boolean; stressOnHand: number;
}
export interface SupplierCall { supplier: string; supplierName: string; lines: number; units: number; value: number; parts: number }
export interface CoveredBuying {
  asOf: string; policy: { minShelfDays: number; horizonDays: number; stressShelfDays: number };
  summary: { parts: number; lines: number; units: number; value: number; safeParts: number; safeValue: number };
  parts: CoveredPart[]; bySupplier: SupplierCall[]; note: string;
}

export interface OpenList { open: number; value: number }
export interface ActivityEntry {
  at: string; user: string; kind: "tracked" | "done" | "reopened"; uid: string; title: string; value: number;
  category: string | null; before: OpenList; after: OpenList;
}
export interface ActivityLog {
  entries: ActivityEntry[]; total: number; summary: { done: number; value: number; tracked: number; reopened: number }; note: string;
}

export interface PromiseOdds {
  asOf: string; item: string; name: string; quantity: number; by: string; oddsPct: number; verdict: "likely" | "possible" | "unlikely";
  onPlan: boolean; trials: number; ordersAhead: number; limiting: { item: string; name: string; sharePct: number }[];
  ladder: { quantity: number; oddsPct: number; onPlan: boolean }[]; biggestSafe: number | null; policy: { minShelfDays: number }; note: string;
}
