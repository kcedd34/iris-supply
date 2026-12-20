import { useState } from "react";
import { useCoveredBuying, useTrucksSim } from "../api/hooks";
import type { CoveredPart, Truck } from "../api/types";
import { count, money, plural, shortDate } from "../lib/format";
import { useAsOf } from "../state/asof";
import { Callout, Card, CardHead, Chip, ErrorBox, Skeleton, Stat } from "../ui/Primitives";
import { Stepper } from "../ui/Stepper";

function TruckRow({ truck, rank }: { truck: Truck; rank: number }) {
  return (
    <tr data-testid="truck-row">
      <td className="num">{rank}</td>
      <td>
        <strong>{truck.supplierName}</strong>
        <div className="muted small"><span className="mono">{truck.shipment.slice(0, 8)}</span> · {truck.parts.map((p) => `${count(p.quantity)} ${p.item}`).join(", ")}</div>
      </td>
      <td>
        {truck.eta ? shortDate(truck.eta) : "-"}
        {truck.daysLate > 0 && <div><Chip kind="poor">{plural(truck.daysLate, "day")} late</Chip></div>}
      </td>
      <td className="num">{count(truck.gainOrders)}</td>
      <td className="num">{money(truck.gainValue)}</td>
      <td className="num">{truck.displacedLines > 0 ? <span title="Order lines that were covered and give way because earlier lines take their stock">{count(truck.displacedLines)}</span> : "None"}</td>
    </tr>
  );
}

export function TrucksPanel() {
  const { asOf } = useAsOf();
  const [minDays, setMinDays] = useState(21);
  const sim = useTrucksSim(minDays, asOf);
  const data = sim.data;
  const top = data?.trucks[0];
  return (
    <div className="stack" data-testid="trucks-panel">
      <div className="row" style={{ alignItems: "flex-end" }}>
        <Stepper label="Minimum shelf life (days)" value={minDays} min={0} max={120} step={7} onChange={setMinDays} />
      </div>
      {sim.isError && <ErrorBox error={sim.error} retry={() => sim.refetch()} />}
      {data ? (
        <>
          <Callout tone={top ? "warn" : "ok"}>
            <span data-testid="trucks-headline">
              {top
                ? <>Call <strong>{top.supplierName}</strong> first: its shipment of {top.parts.map((p) => `${count(p.quantity)} ${p.item}`).join(", ")} would let <strong>{plural(top.gainOrders, "more order")}</strong> ship, worth {money(top.gainValue)}. {data.helpful} of the {data.tried} shipments on the road would free at least one order.</>
                : <>No shipment on the road would free another order: the stock on hand already covers everything it can.</>}
            </span>
          </Callout>
          {top && (
            <Card>
              <CardHead title="Shipments on the road, in the order to chase them" note={`Each one added alone to the stock on hand, against ${plural(data.baseline.orders, "open order")}. Showing ${data.trucks.length} of ${data.helpful}.`} />
              <div className="card-body table-wrap">
                <table className="table">
                  <thead><tr><th className="num">#</th><th>Supplier and load</th><th>ETA</th><th className="num">Orders freed</th><th className="num">Value freed</th><th className="num">Lines displaced</th></tr></thead>
                  <tbody>{data.trucks.map((t, i) => <TruckRow key={t.shipment} truck={t} rank={i + 1} />)}</tbody>
                </table>
              </div>
            </Card>
          )}
          <p className="muted small" style={{ maxWidth: 680 }}>{data.note} Displaced lines were covered before: a freed order earlier in the ship-by sequence takes the stock they would have used.</p>
        </>
      ) : !sim.isError && <Skeleton height={260} />}
    </div>
  );
}

function BuyingPart({ part }: { part: CoveredPart }) {
  return (
    <Card>
      <CardHead title={`${part.name} (${part.item})`} note={`${plural(part.lines, "purchase line")} not shipped yet, ${count(part.units)} units, ${money(part.value)}`} />
      <div className="card-body stack">
        <p className="small" data-testid="buying-stress">
          <strong>{part.safe ? "Safe to stop." : "Borderline."}</strong>{" "}
          {part.safe ? "Still covered if every lot needs a week more shelf life." : "Covered today, but not if the shelf-life rule gets a week stricter. Push the line out instead of cancelling it."}
        </p>
        <p className="small" data-testid="buying-reason">{part.reason} {count(part.onHand)} on hand against {count(part.demand)} needed{part.onTheRoad > 0 ? `; ${count(part.onTheRoad)} more are on the road` : ""}.</p>
        <details>
          <summary>{part.lines > part.purchaseLines.length ? `The ${part.purchaseLines.length} largest of ${part.lines} purchase lines` : "The purchase lines"}</summary>
          <div className="table-wrap" style={{ marginTop: 8 }}>
            <table className="table">
              <thead><tr><th>Purchase order</th><th>Supplier</th><th>Delivery due</th><th className="num">Units</th><th className="num">Value</th></tr></thead>
              <tbody>
                {part.purchaseLines.map((l) => (
                  <tr key={l.line}><td><span className="mono">{l.order.slice(0, 8)}</span></td><td>{l.supplierName}</td><td>{l.due ? shortDate(l.due) : "-"}</td><td className="num">{count(l.units)}</td><td className="num">{money(l.value)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </div>
    </Card>
  );
}

export function BuyingPanel() {
  const { asOf } = useAsOf();
  const [horizon, setHorizon] = useState(21);
  const [minDays, setMinDays] = useState(21);
  const sim = useCoveredBuying(horizon, minDays, asOf);
  const data = sim.data;
  return (
    <div className="stack" data-testid="buying-panel">
      <div className="row" style={{ alignItems: "flex-end" }}>
        <Stepper label="Look ahead (days)" value={horizon} min={7} max={90} step={7} onChange={setHorizon} />
        <Stepper label="Minimum shelf life (days)" value={minDays} min={0} max={120} step={7} onChange={setMinDays} />
      </div>
      {sim.isError && <ErrorBox error={sim.error} retry={() => sim.refetch()} />}
      {data ? (
        <>
          <Callout tone={data.summary.parts ? "warn" : "ok"}>
            <span data-testid="buying-headline">
              {data.summary.parts
                ? <>The shelf already covers the open orders of the next {plural(data.policy.horizonDays, "day")} for <strong>{plural(data.summary.parts, "part")}</strong>, and <strong>{plural(data.summary.lines, "purchase line")} worth {money(data.summary.value)}</strong> have not shipped. Those can be stopped or pushed out.</>
                : <>Every part with an open purchase line is still needed by the orders of the next {plural(data.policy.horizonDays, "day")}.</>}
            </span>
          </Callout>
          {data.summary.parts > 0 && (
            <div className="stats">
              <Stat label="Parts covered" value={count(data.summary.parts)} />
              <Stat label="Purchase lines to review" value={count(data.summary.lines)} />
              <Stat label="Value not yet shipped" value={money(data.summary.value)} tone="good" note={`${count(data.summary.units)} units`} />
            </div>
          )}
          {data.bySupplier.length > 0 && (
            <Card>
              <CardHead title="Who to call" note={`${data.summary.safeParts} of ${data.summary.parts} parts are safe to stop, worth ${money(data.summary.safeValue)}`} />
              <div className="table-wrap">
                <table className="table" data-testid="buying-callsheet">
                  <thead><tr><th>Supplier</th><th className="num">Parts</th><th className="num">Purchase lines</th><th className="num">Units</th><th className="num">Value to push out</th></tr></thead>
                  <tbody>
                    {data.bySupplier.map((s) => (
                      <tr key={s.supplier} data-testid="callsheet-row"><td>{s.supplierName}</td><td className="num">{count(s.parts)}</td><td className="num">{count(s.lines)}</td><td className="num">{count(s.units)}</td><td className="num">{money(s.value)}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
          {data.parts.map((p) => <BuyingPart key={p.item} part={p} />)}
          <p className="muted small" style={{ maxWidth: 680 }}>{data.note} Raise the look-ahead to see which parts the later orders still need.</p>
        </>
      ) : !sim.isError && <Skeleton height={260} />}
    </div>
  );
}
