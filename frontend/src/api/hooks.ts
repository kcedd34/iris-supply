import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { get, post } from "./client";
import type {
  ActivityLog, Brief, CoveredBuying, PromiseOdds, DelaySim, HoldSim, Shortage, Expiring, Humidity, ItemInfo, ItemLots, Issues, Kpi, Meta, NextLot, Pick, ProductionStats, ReceiptSim,
  RefreshResult, Sales, SupplierDetail, Supplier, RevenueRow, TrucksSim,
} from "./types";

const STALE = 30_000;

export const useMeta = (asOf?: string) =>
  useQuery({ queryKey: ["meta", asOf], queryFn: () => get<Meta>("/meta", { asOf }), staleTime: STALE });

export const useBrief = (asOf?: string) =>
  useQuery({ queryKey: ["brief", asOf], queryFn: () => get<Brief>("/brief", { asOf }), staleTime: STALE });

export const useSuppliers = (asOf?: string) =>
  useQuery({ queryKey: ["suppliers", asOf], queryFn: () => get<{ suppliers: Supplier[] }>("/suppliers", { asOf }), staleTime: STALE });

export const useSupplier = (id: string | undefined, asOf?: string) =>
  useQuery({
    queryKey: ["supplier", id, asOf],
    queryFn: () => get<SupplierDetail>(`/suppliers/${id}`, { asOf }),
    enabled: !!id,
    staleTime: STALE,
  });

export const useItems = (q = "") =>
  useQuery({ queryKey: ["items", q], queryFn: () => get<{ items: ItemInfo[] }>("/items", { q }), staleTime: 5 * 60_000 });

export const useNextLot = (id: string | undefined, asOf?: string, minDays?: number) =>
  useQuery({
    queryKey: ["next-lot", id, asOf, minDays],
    queryFn: () => get<NextLot>(`/items/${id}/next-lot`, { asOf, minDays }, true),
    enabled: !!id,
    staleTime: STALE,
  });

export const useItemLots = (id: string | undefined, asOf?: string, minDays?: number) =>
  useQuery({
    queryKey: ["item-lots", id, asOf, minDays],
    queryFn: () => get<ItemLots>(`/items/${id}/lots`, { asOf, minDays }),
    enabled: !!id,
    staleTime: STALE,
  });

export const useExpiring = (asOf?: string, withinDays?: number) =>
  useQuery({ queryKey: ["expiring", asOf, withinDays], queryFn: () => get<Expiring>("/lots/expiring", { asOf, withinDays }), staleTime: STALE });

export const usePick = (basket: string | undefined, qty: number, asOf?: string, minDays?: number) =>
  useQuery({
    queryKey: ["pick", basket, qty, asOf, minDays],
    queryFn: () => get<Pick>(`/baskets/${basket}/pick`, { qty, asOf, minDays }, true),
    enabled: !!basket && qty > 0,
    staleTime: STALE,
  });

export const useOrders = (asOf?: string) =>
  useQuery({ queryKey: ["orders", asOf], queryFn: () => get<Sales & { asOf: string }>("/orders", { asOf }), staleTime: STALE });

export const useRevenue = (asOf?: string) =>
  useQuery({ queryKey: ["revenue", asOf], queryFn: () => get<{ products: RevenueRow[] }>("/revenue", { asOf }), staleTime: STALE });

export const useHumidity = (asOf?: string) =>
  useQuery({ queryKey: ["humidity", asOf], queryFn: () => get<Humidity>("/humidity", { asOf }), staleTime: STALE });

export const useIssues = () =>
  useQuery({ queryKey: ["issues"], queryFn: () => get<Issues>("/issues"), staleTime: 10_000 });

export const useKpis = () =>
  useQuery({ queryKey: ["kpis"], queryFn: () => get<{ kpis: Kpi[] }>("/kpis"), staleTime: STALE });

export function useRefreshWeather(asOf?: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => post<RefreshResult>("/humidity/refresh", { asOf }),
    onSuccess: () => {
      for (const key of ["humidity", "brief", "issues", "kpis"]) void client.invalidateQueries({ queryKey: [key] });
    },
  });
}

export interface ReceiptQuery { item: string; qty: number; arrives: string; expires: string; minDays: number; inbound: boolean }

export const useReceiptSim = (q: ReceiptQuery, asOf?: string) =>
  useQuery({
    queryKey: ["sim-receipt", q, asOf],
    queryFn: () => get<ReceiptSim>("/simulate/receipt", { item: q.item, qty: q.qty, arrives: q.arrives, expires: q.expires, minDays: q.minDays, inbound: q.inbound, asOf }, true),
    enabled: !!q.item && q.qty > 0 && !!q.arrives && !!q.expires,
    staleTime: STALE,
    placeholderData: (previous) => previous,
  });

export const useHoldSim = (item: string, lot: string, minDays: number, asOf?: string) =>
  useQuery({
    queryKey: ["sim-hold", item, lot, minDays, asOf],
    queryFn: () => get<HoldSim>("/simulate/hold", { item, lot, minDays, asOf }, true),
    enabled: !!item,
    staleTime: STALE,
    placeholderData: (previous) => previous,
  });

export const useTrucksSim = (minDays: number, asOf?: string) =>
  useQuery({
    queryKey: ["sim-trucks", minDays, asOf],
    queryFn: () => get<TrucksSim>("/simulate/trucks", { minDays, asOf }, true),
    staleTime: STALE,
    placeholderData: (previous) => previous,
  });

export const usePromise = (item: string, qty: number, by: string, minDays: number, asOf?: string) =>
  useQuery({
    queryKey: ["promise", item, qty, by, minDays, asOf],
    queryFn: () => get<PromiseOdds>("/simulate/promise", { item, qty, by, minDays, asOf }, true),
    enabled: !!item && qty > 0 && !!by,
    staleTime: STALE,
    placeholderData: (previous) => previous,
  });

export const useCoveredBuying = (horizonDays: number, minDays: number, asOf?: string) =>
  useQuery({
    queryKey: ["covered-buying", horizonDays, minDays, asOf],
    queryFn: () => get<CoveredBuying>("/purchasing/covered", { horizonDays, minDays, asOf }, true),
    staleTime: STALE,
    placeholderData: (previous) => previous,
  });

export const useActivity = () => useQuery({ queryKey: ["activity"], queryFn: () => get<ActivityLog>("/activity", { limit: 100 }), staleTime: 0 });

export const useDelaySim = (supplier: string, minDays: number, asOf?: string) =>
  useQuery({
    queryKey: ["sim-delay", supplier, minDays, asOf],
    queryFn: () => get<DelaySim>("/simulate/delay", { supplier, minDays, asOf }, true),
    staleTime: STALE,
    placeholderData: (previous) => previous,
  });

export const useShortage = (slipDays: number, minDays: number, asOf?: string) =>
  useQuery({
    queryKey: ["shortage", slipDays, minDays, asOf],
    queryFn: () => get<Shortage>("/shortage", { slipDays, minDays, asOf }, true),
    staleTime: STALE,
    placeholderData: (previous) => previous,
  });

export const useProduction = (hours: number) =>
  useQuery({ queryKey: ["production", hours], queryFn: () => get<ProductionStats>("/production", { hours }), staleTime: 15_000 });

/** Track an action as a SCO issue, mark it done, or open it again. */
export function useIssueActions(asOf?: string) {
  const client = useQueryClient();
  const done = () => {
    for (const key of ["brief", "issues", "kpis", "activity"]) void client.invalidateQueries({ queryKey: [key] });
  };
  return {
    track: useMutation({ mutationFn: (actionId: string) => post<{ uid: string }>(`/actions/${encodeURIComponent(actionId)}/track`, { asOf }), onSuccess: done }),
    close: useMutation({ mutationFn: (uid: string) => post<{ uid: string }>(`/issues/${encodeURIComponent(uid)}/close`), onSuccess: done }),
    reopen: useMutation({ mutationFn: (uid: string) => post<{ uid: string }>(`/issues/${encodeURIComponent(uid)}/reopen`), onSuccess: done }),
  };
}

export interface OpenApiParam { name: string; in: string; required?: boolean; description?: string; schema?: { type?: string; default?: unknown; example?: unknown } }
export interface OpenApiOperation { summary?: string; description?: string; parameters?: OpenApiParam[] }
export interface OpenApiDoc { info: { title: string; version: string }; paths: Record<string, Record<string, OpenApiOperation>> }

export const useOpenApi = () => useQuery({ queryKey: ["openapi"], queryFn: () => get<OpenApiDoc>("/openapi"), staleTime: 10 * 60_000 });
