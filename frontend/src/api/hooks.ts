import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { get, post } from "./client";
import type {
  Brief, Expiring, Humidity, ItemInfo, ItemLots, Issues, Kpi, Meta, NextLot, Pick, RefreshResult, Sales, SupplierDetail,
  Supplier, RevenueRow,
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
