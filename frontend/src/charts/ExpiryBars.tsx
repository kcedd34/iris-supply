import type { ExpiringItem } from "../api/types";
import { count } from "../lib/format";

/** Expired and soon-to-expire units per item, as stacked bars. */
export function ExpiryBars({ items, onPick, limit = 8 }: { items: ExpiringItem[]; onPick?: (item: string) => void; limit?: number }) {
  const rows = items.slice(0, limit);
  const max = Math.max(1, ...rows.map((r) => r.expired + r.expiring));
  if (!rows.length) return <p className="muted">Nothing is expiring in this window.</p>;
  return (
    <div className="bars" role="list">
      {rows.map((row) => (
        <div className="bars-row" role="listitem" key={row.item}>
          <button className="row-link label" onClick={() => onPick?.(row.item)} title={row.name ?? row.item}>{row.name ?? row.item}</button>
          <div className="stackbar" role="img" aria-label={`${count(row.expired)} expired and ${count(row.expiring)} expiring soon`}>
            <span className="seg-expired" style={{ width: `${(100 * row.expired) / max}%` }} />
            <span className="seg-expiring" style={{ width: `${(100 * row.expiring) / max}%` }} />
          </div>
          <span className="num small">{count(row.expired + row.expiring)}</span>
        </div>
      ))}
      <div className="legend">
        <span><i style={{ background: "var(--accent)" }} />Expired</span>
        <span><i style={{ background: "#d29a1c" }} />Expiring within the window</span>
      </div>
    </div>
  );
}
