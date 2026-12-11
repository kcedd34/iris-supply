import { createContext, useCallback, useContext, useMemo, type ReactNode } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";

interface AsOfState {
  /** The explicit asOf in the URL, or undefined for the server's default clock. */
  asOf: string | undefined;
  setAsOf: (value: string | undefined) => void;
  /** Builds a link target that keeps the chosen moment. */
  to: (path: string, extra?: Record<string, string | undefined>) => string;
}

const Context = createContext<AsOfState | null>(null);

/** Accepts 2026-12-14 or 2026-12-14 08:00:00; anything else is ignored. */
export function cleanAsOf(raw: string | null): string | undefined {
  if (!raw) return undefined;
  const value = raw.trim().replace("T", " ");
  return /^\d{4}-\d{2}-\d{2}( \d{2}:\d{2}(:\d{2})?)?$/.test(value) ? value : undefined;
}

export function AsOfProvider({ children }: { children: ReactNode }) {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const asOf = cleanAsOf(params.get("asOf"));

  const setAsOf = useCallback(
    (value: string | undefined) => {
      const next = new URLSearchParams(params);
      if (value) next.set("asOf", value);
      else next.delete("asOf");
      setParams(next, { replace: false });
    },
    [params, setParams],
  );

  const to = useCallback(
    (path: string, extra: Record<string, string | undefined> = {}) => {
      const next = new URLSearchParams();
      if (asOf) next.set("asOf", asOf);
      for (const [key, value] of Object.entries(extra)) if (value) next.set(key, value);
      const text = next.toString();
      return text ? `${path}?${text}` : path;
    },
    [asOf],
  );

  const value = useMemo(() => ({ asOf, setAsOf, to }), [asOf, setAsOf, to]);
  void navigate;
  void location;
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useAsOf(): AsOfState {
  const value = useContext(Context);
  if (!value) throw new Error("useAsOf needs an AsOfProvider");
  return value;
}
