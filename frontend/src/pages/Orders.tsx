import { useBrief, useOrders, useRevenue } from "../api/hooks";
import { count, money, pct, shortDate } from "../lib/format";
import { useAsOf } from "../state/asof";
import { Card, CardHead, Chip, ErrorBox, PageHead, Skeleton, Stat } from "../ui/Primitives";

export function OrdersPage() {
  const { asOf } = useAsOf();
  const orders = useOrders(asOf);
  const revenue = useRevenue(asOf);
  const brief = useBrief(asOf);
  if (orders.isError) return <ErrorBox error={orders.error} retry={() => orders.refetch()} />;
  if (!orders.data || !revenue.data) return <div className="stack"><Skeleton height={90} /><Skeleton height={300} /></div>;
  const o = orders.data;
  const rows = revenue.data.products;
  const total = rows.reduce((n, r) => n + r.revenue, 0);
  const max = Math.max(1, ...rows.map((r) => r.revenue));
  return (
    <div className="stack" style={{ gap: 20 }}>
      <PageHead title="Orders and revenue" lead="The state of the stores' orders on one screen: what is late, what is booked, and which baskets earn the most." />
      <div className="stats">
        <Stat label="Late store orders" value={count(o.promisedLate)} tone={o.promisedLate ? "watch" : "good"} note={`${money(o.promisedLateValue)}, promised after the requested date`} />
        <Stat label="Open orders" value={count(o.open)} note={`${money(o.openValue)} still to ship`} />
        <Stat label="Delivered late" value={pct(o.deliveredLatePct)} tone={(o.deliveredLatePct ?? 0) > 30 ? "poor" : "watch"} note={`${count(o.deliveredLate)} of ${count(o.delivered)} delivered orders`} />
        <Stat label="Total revenue" value={money(total)} note={`${money(rows.reduce((n, r) => n + r.openRevenue, 0))} not shipped yet`} />
        <Stat label="Stock expired or expiring" value={pct(brief.data?.expiring.percentAtRisk)} tone={(brief.data?.expiring.percentAtRisk ?? 0) > 25 ? "poor" : "watch"} note="Share of units on the racks" />
      </div>

      <div className="grid cols-2" style={{ alignItems: "start" }}>
        <Card>
          <CardHead title="Revenue by product" note="Order line value, shipped and still open" />
          <div className="card-body">
            <ul className="bars" style={{ listStyle: "none", margin: 0, padding: 0 }}>
              {rows.map((r) => (
                <li key={r.item} className="bars-row">
                  <span className="label" title={r.name}>{r.name}</span>
                  <div className="stackbar" role="img" aria-label={`${money(r.revenue - r.openRevenue)} shipped, ${money(r.openRevenue)} open`}>
                    <span className="seg-ok" style={{ width: `${(100 * (r.revenue - r.openRevenue)) / max}%` }} />
                    <span className="seg-expiring" style={{ width: `${(100 * r.openRevenue) / max}%` }} />
                  </div>
                  <span className="num small"><strong>{money(r.revenue)}</strong></span>
                </li>
              ))}
            </ul>
            <div className="legend" style={{ marginTop: 12 }}>
              <span><i style={{ background: "var(--ok)" }} />Shipped or closed</span>
              <span><i style={{ background: "#d29a1c" }} />Open</span>
            </div>
          </div>
        </Card>
        <Card>
          <CardHead title="Late orders" note={`Oldest promise first, ${count(o.lateOrderCount)} in total`} />
          <div className="card-body table-wrap" style={{ maxHeight: 460, overflow: "auto" }} tabIndex={0} role="region" aria-label="Late orders, scrollable">
            <table className="table">
              <thead><tr><th>Order</th><th>Customer</th><th>Requested</th><th>Committed</th><th className="num">Days late</th><th className="num">Value</th></tr></thead>
              <tbody>
                {o.lateOrders.slice(0, 25).map((l) => (
                  <tr key={l.order}>
                    <td className="mono">{l.order.slice(0, 8)}</td>
                    <td>{l.customer}</td>
                    <td>{shortDate(l.requested)}</td>
                    <td>{shortDate(l.committed)}</td>
                    <td className="num"><Chip kind={l.daysLate >= 10 ? "short" : "watch"}>{l.daysLate}</Chip></td>
                    <td className="num">{money(l.value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </div>
  );
}
