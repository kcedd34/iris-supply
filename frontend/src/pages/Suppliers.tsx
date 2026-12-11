import { useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { useKpis, useSupplier, useSuppliers } from "../api/hooks";
import type { Supplier } from "../api/types";
import { TrendChart } from "../charts/TrendChart";
import { count, money, pct, shortDate } from "../lib/format";
import { toneOf } from "../lib/risk";
import { useAsOf } from "../state/asof";
import { Bar, Callout, Card, CardHead, Chip, Empty, ErrorBox, PageHead, Skeleton, StatusChip } from "../ui/Primitives";
import { Icon } from "../ui/Icons";

function Detail({ id }: { id: string }) {
  const { asOf } = useAsOf();
  const { data, isError, error, refetch } = useSupplier(id, asOf);
  const kpis = useKpis();
  if (isError) return <ErrorBox error={error} retry={() => refetch()} />;
  if (!data) return <Skeleton height={420} />;
  const official = kpis.data?.kpis.find((k) => k.kpiName === "RushDeskSupplierOnTime" && k.expandDimension === "supplier")
    ?.values?.find((v) => v.label.toLowerCase() === data.name.toLowerCase());
  return (
    <Card className="detail">
      <div className="card-pad stack" style={{ gap: 18 }}>
        <div className="row spread">
          <div>
            <h2 style={{ fontSize: "1.3rem", fontFamily: "var(--font-display)" }}>{data.name}</h2>
            <p className="muted small">{data.id}, {data.tier} supplier</p>
          </div>
          <StatusChip status={data.status} />
        </div>

        <div className="row" style={{ gap: 28 }}>
          <div>
            <div className="stat-value">{pct(data.onTimePct)}</div>
            <div className="small muted">on time, {count(data.deliveries)} deliveries</div>
          </div>
          <div>
            <div className="stat-value">{data.avgDaysLate.toFixed(1)}</div>
            <div className="small muted">days late on average</div>
          </div>
          <div>
            <div className="stat-value">{data.avgLeadDays.toFixed(1)}</div>
            <div className="small muted">days from order to dock</div>
          </div>
        </div>

        {official && (
          <p className="small muted" title="Value of the SCO Business KPI RushDeskSupplierOnTime for this supplier">
            SCO Business KPI <code>RushDeskSupplierOnTime</code>: <strong>{official.value}%</strong>
            {official.details ? ` (${official.details.rawValue} of ${official.details.baseValue})` : ""}
          </p>
        )}

        {data.contact && (
          <div className="card card-pad" style={{ boxShadow: "none", background: "var(--surface-2)" }}>
            <div className="row spread">
              <div>
                <strong>{data.contact.name}</strong>
                <div className="small muted">{data.contact.role}</div>
              </div>
              <div className="row">
                <a className="btn btn-primary btn-sm" href={`tel:${data.contact.phone}`}><Icon.Phone /> {data.contact.phone}</a>
                <a className="btn btn-sm" href={`mailto:${data.contact.email}`}>Email</a>
              </div>
            </div>
          </div>
        )}

        <div>
          <h3>Weekly on-time rate</h3>
          <TrendChart points={data.weekly} watch={90} warning={80} />
        </div>

        <div className="grid cols-2">
          <div>
            <h3>On the road</h3>
            <p>{count(data.inTransit.shipments)} shipments, {money(data.inTransit.value)}</p>
            <p className={data.inTransit.projectedLate ? "" : "muted"}>
              {data.inTransit.projectedLate ? <><Chip kind="short">{data.inTransit.projectedLate} projected late</Chip> by up to {data.inTransit.worstDays} days</> : "None projected late"}
            </p>
          </div>
          <div>
            <h3>Ordered, not shipped</h3>
            <p>{count(data.notShipped.orders)} orders, {money(data.notShipped.value)}</p>
            <p className="muted small">{data.notShipped.nextShipBy ? `Oldest ship-by date ${shortDate(data.notShipped.nextShipBy)}` : "Nothing waiting"}</p>
          </div>
        </div>

        <div>
          <h3>Supplies</h3>
          <p className="small">{data.supplies.map((s) => s.name).join(", ") || "-"}</p>
        </div>

        <div>
          <h3>Latest late deliveries</h3>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Requested</th><th>Arrived</th><th className="num">Days late</th><th className="num">Order value</th></tr></thead>
              <tbody>
                {data.latestLate.slice(0, 8).map((l) => (
                  <tr key={l.shipmentId}>
                    <td>{shortDate(l.requested)}</td>
                    <td>{shortDate(l.delivered)}</td>
                    <td className="num">{l.daysLate}</td>
                    <td className="num">{money(l.orderValue)}</td>
                  </tr>
                ))}
                {data.latestLate.length === 0 && <tr><td colSpan={4} className="muted">No late deliveries.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </Card>
  );
}

export function SuppliersPage() {
  const { asOf } = useAsOf();
  const [params, setParams] = useSearchParams();
  const { data, isError, error, refetch } = useSuppliers(asOf);
  const rows: Supplier[] = data?.suppliers ?? [];
  const selected = params.get("id") ?? undefined;

  useEffect(() => {
    if (!selected && rows.length) {
      const next = new URLSearchParams(params);
      next.set("id", rows[0].id);
      setParams(next, { replace: true });
    }
  }, [selected, rows, params, setParams]);

  const choose = (id: string) => {
    const next = new URLSearchParams(params);
    next.set("id", id);
    setParams(next);
  };

  return (
    <div className="stack" style={{ gap: 20 }}>
      <PageHead title="Suppliers" lead="How often each supplier delivers on or before the date the purchase order asked for. Lowest first, because that is who you call." />
      {isError && <ErrorBox error={error} retry={() => refetch()} />}
      {!data && !isError && <Skeleton height={300} />}
      {data && rows.length === 0 && <Card><Empty title="No suppliers found" /></Card>}
      {data && rows.length > 0 && (
        <div className="grid cols-wide">
          <Card>
            <CardHead title="On-time delivery" note="Delivered shipments against the purchase order's requested date" />
            <div className="card-body table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Supplier</th><th>On time</th><th className="num">Late</th><th className="num">Avg days late</th>
                    <th className="num">Last 14 days</th><th className="num">On the road, late</th><th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((s) => (
                    <tr key={s.id} className={`clickable ${selected === s.id ? "selected" : ""}`} onClick={() => choose(s.id)}>
                      <td className="name">
                        <button className="row-link" aria-pressed={selected === s.id} onClick={(e) => { e.stopPropagation(); choose(s.id); }}>{s.name}</button>
                        <div className="muted small">{s.tier}</div>
                      </td>
                      <td style={{ minWidth: 150 }}>
                        <div className="meter"><strong className="num">{pct(s.onTimePct, 1)}</strong><Bar value={s.onTimePct ?? 0} tone={toneOf(s.status)} /></div>
                      </td>
                      <td className="num">{count(s.late)}</td>
                      <td className="num">{s.avgDaysLate.toFixed(2)}</td>
                      <td className="num">
                        {pct(s.recentOnTimePct)}
                        {s.trend != null && <span className={`small ${s.trend < -5 ? "chip-poor" : "muted"}`} style={{ marginLeft: 6, background: "none" }}>{s.trend > 0 ? "+" : ""}{s.trend.toFixed(0)}</span>}
                      </td>
                      <td className="num">{s.inTransit.projectedLate} of {s.inTransit.shipments}</td>
                      <td><StatusChip status={s.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
          {selected ? <Detail id={selected} /> : <Skeleton height={300} />}
        </div>
      )}
      <Callout>
        <span>On time means the goods reached the dock on or before the purchase order's requested delivery date. The same rule feeds the SCO Business KPI <code>RushDeskSupplierOnTime</code>.</span>
      </Callout>
    </div>
  );
}
