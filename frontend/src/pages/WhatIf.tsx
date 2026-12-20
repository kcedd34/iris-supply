import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useDelaySim, useHoldSim, useItems, useMeta, useReceiptSim, useShortage, useSuppliers } from "../api/hooks";
import type { DelaySim, HoldSim, PlanChange, ReceiptSim, ShortagePart } from "../api/types";
import { count, dateOnly, money, plural, shortDate } from "../lib/format";
import { useAsOf } from "../state/asof";
import { Bar, Callout, Card, CardHead, Chip, ErrorBox, PageHead, Skeleton, Stat } from "../ui/Primitives";
import { Combobox } from "../ui/Combobox";
import { Stepper } from "../ui/Stepper";
import { BuyingPanel, PromisePanel, TrucksPanel } from "./Planning";

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function Changes({ rows, total, label, hint }: { rows: PlanChange[]; total: number; label: string; hint?: string }) {
  const [all, setAll] = useState(false);
  const shown = all ? rows : rows.slice(0, 8);
  if (!rows.length) return null;
  return (
    <Card>
      <CardHead title={label} note={`${plural(total, "order line")}${total > rows.length ? `, the first ${rows.length} shown` : ""}${hint ? `. ${hint}` : ""}`} />
      <div className="card-body table-wrap">
        <table className="table">
          <thead><tr><th>Order</th><th>Store</th><th>Basket</th><th className="num">Qty</th><th>Ship by</th><th className="num">Value</th></tr></thead>
          <tbody>
            {shown.map((r, i) => (
              <tr key={`${r.order}-${r.basket}-${i}`}>
                <td><span className="mono">{r.order.slice(0, 8)}</span></td><td>{r.customer}</td><td>{r.basket}</td>
                <td className="num">{count(r.quantity)}</td><td>{shortDate(r.shipBy)}</td><td className="num">{money(r.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length > 8 && <button className="btn btn-sm" style={{ marginTop: 10 }} onClick={() => setAll((v) => !v)}>{all ? "Show fewer" : `Show ${rows.length - 8} more`}</button>}
      </div>
    </Card>
  );
}

function download(sim: ReceiptSim) {
  const blob = new Blob([JSON.stringify(sim, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${sim.receiptId}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

function ReceiptResult({ sim, names, onUnits }: { sim: ReceiptSim; names: Record<string, string>; onUnits: (units: number) => void }) {
  const { before, after, gain, verdict } = sim;
  return (
    <div className="stack" data-testid="receipt-result">
      <Callout tone={verdict.usable ? undefined : "warn"}>
        <div className="stack" style={{ gap: 4 }}>
          <strong>{verdict.usable ? (verdict.boundary ? "It ships, on the boundary day only." : "The receipt is usable.") : "Hold this receipt: it cannot ship."}</strong>
          <span data-testid="verdict">{verdict.reason}</span>
        </div>
      </Callout>
      <div className="stats">
        <Stat label="Orders that can ship" value={`${count(before.coveredOrders)} → ${count(after.coveredOrders)}`} tone={gain.orders > 0 ? "good" : "none"} note={gain.orders > 0 ? `${plural(gain.orders, "more order")}` : "No change"} />
        <Stat label="Order value covered" value={`${money(before.coveredValue)} → ${money(after.coveredValue)}`} tone={gain.value > 0 ? "good" : "none"} note={gain.value > 0 ? `+${money(gain.value)}` : "No change"} />
        <Stat label="Receipt units used" value={count(sim.usedUnits)} note={`${count(sim.unusedUnits)} of ${count(sim.receipt.quantity)} not needed in this window`} />
      </div>
      {sim.minimum && (
        <Callout tone={sim.minimum.saved > 0 ? "ok" : "info"}>
          <div className="row spread">
            <span data-testid="minimum">
              {sim.minimum.saved > 0
                ? <>Only <strong>{count(sim.minimum.units)} of {count(sim.receipt.quantity)} units</strong> are needed to cover the same {plural(sim.minimum.lines, "order line")}. Pick these first; {count(sim.minimum.saved)} can wait.</>
                : <>All {count(sim.minimum.units)} units are needed: one fewer and an order line stops shipping.</>}
            </span>
            {sim.minimum.saved > 0 && <button className="btn btn-sm" onClick={() => onUnits(sim.minimum!.units)}>Test {count(sim.minimum.units)}</button>}
          </div>
        </Callout>
      )}
      <Changes rows={sim.gained} total={sim.gainedCount} label="Order lines that can ship because of the receipt" />
      {sim.lostCount > 0 && <Changes rows={sim.lost} total={sim.lostCount} label="Later order lines that give way" hint="The receipt lets earlier lines ship, and they take the lots these lines would have used" />}
      <Card>
        <CardHead title="What still stops orders" note={`${plural(sim.stillBlocked.lines, "order line")} cannot ship even with this receipt`} />
        <div className="card-body">
          {sim.stillBlocked.byPart.length === 0 ? <p className="muted">Every open order line in the window can ship.</p> : (
            <ul className="stack" style={{ listStyle: "none", margin: 0, padding: 0, gap: 8 }}>
              {sim.stillBlocked.byPart.map((p) => (
                <li key={p.item} className="row spread"><span><strong>{names[p.item] ?? p.item}</strong> <span className="muted small">{p.item}</span></span><span>{plural(p.lines, "line")} waiting</span></li>
              ))}
            </ul>
          )}
        </div>
      </Card>
      <div className="row spread">
        <p className="small muted" style={{ maxWidth: 620 }}>{sim.note} Receipt <code>{sim.receiptId}</code> fingerprints the inputs and the outcome, so a rerun on the same snapshot can be checked against the file.</p>
        <button className="btn" onClick={() => download(sim)}>Download receipt</button>
      </div>
    </div>
  );
}

function ReceiptPanel() {
  const [query] = useSearchParams();
  const { asOf } = useAsOf();
  const meta = useMeta(asOf);
  const items = useItems();
  const base = dateOnly(meta.data?.asOf ?? asOf ?? "2026-12-11");
  const [item, setItem] = useState(query.get("item") || "PART001");
  const [qty, setQty] = useState(Number(query.get("qty")) || 500);
  const [minDays, setMinDays] = useState(21);
  const [inbound, setInbound] = useState(false);
  const [arrivesText, setArrives] = useState<string | undefined>(query.get("arrives") || undefined);
  const [expiresText, setExpires] = useState<string | undefined>();
  const arrives = arrivesText ?? addDays(base, 3);
  const expires = expiresText ?? addDays(arrives, 90);
  const sim = useReceiptSim({ item, qty, arrives, expires, minDays, inbound }, asOf);
  const names = useMemo(() => Object.fromEntries((items.data?.items ?? []).map((i) => [i.id, i.name])), [items.data]);
  const options = useMemo(() => (items.data?.items ?? []).filter((i) => i.type === "Part" || i.id.startsWith("PART")).map((i) => ({ value: i.id, label: i.name, hint: i.id })), [items.data]);
  const preset = (days: number) => setExpires(addDays(arrives, days));

  return (
    <div className="stack">
      <Card>
        <CardHead title="A receipt to test" note="Choose a part, how much arrives, when, and the expiration date printed on the lot." />
        <div className="card-body stack">
          <div className="row" style={{ alignItems: "flex-end" }}>
            <div style={{ minWidth: 260, flex: "1 1 260px" }}>
              <Combobox label="Part" options={options} value={item} onChange={setItem} placeholder="Type a name or id, for example candy" />
            </div>
            <Stepper label="Units received" value={qty} onChange={setQty} step={100} max={100000} />
            <div className="field"><label htmlFor="rc-arrives">Arrives on</label><input id="rc-arrives" type="date" className="input" value={arrives} onChange={(e) => e.target.value && setArrives(e.target.value)} /></div>
            <div className="field"><label htmlFor="rc-expires">Expires on</label><input id="rc-expires" type="date" className="input" value={expires} onChange={(e) => e.target.value && setExpires(e.target.value)} /></div>
            <Stepper label="Minimum shelf life (days)" value={minDays} min={0} max={120} step={7} onChange={setMinDays} />
          </div>
          <div className="row small">
            <span className="muted">Try the edge of the rule:</span>
            <button className="btn btn-sm" onClick={() => preset(90)}>Fresh lot (90 days)</button>
            <button className="btn btn-sm" onClick={() => preset(minDays)}>Exactly {minDays} days left</button>
            <button className="btn btn-sm" onClick={() => preset(Math.max(0, minDays - 1))}>{Math.max(0, minDays - 1)} days left</button>
          </div>
          <label className="row small" style={{ gap: 8 }}>
            <input type="checkbox" checked={inbound} onChange={(e) => setInbound(e.target.checked)} />
            Count the shipments already on the road (by default only the stock on the shelf)
          </label>
        </div>
      </Card>
      {sim.isError && <ErrorBox error={sim.error} retry={() => sim.refetch()} />}
      {sim.data?.error ? <Callout tone="bad">{sim.data.message}</Callout> : sim.data ? <ReceiptResult sim={sim.data} names={names} onUnits={setQty} /> : !sim.isError && <Skeleton height={220} />}
    </div>
  );
}

function HoldRanking({ sim, onPick }: { sim: HoldSim; onPick: (lot: string) => void }) {
  const rows = sim.candidates ?? [];
  const top = rows[0];
  return (
    <div className="stack" data-testid="hold-ranking">
      <Callout tone={top && top.lostLines > 0 ? "warn" : "ok"}>
        <span data-testid="hold-headline">
          {rows.length === 0
            ? <>No lot of {sim.item.name} is in stock, so there is nothing to hold.</>
            : top.lostLines > 0
              ? <>Inspect <strong>{top.label}</strong> first: holding it stops {plural(top.lostLines, "order line")} worth {money(top.lostValue)}. The other lots can be held without losing an order.</>
              : <>Orders do not lean on any single lot of {sim.item.name}: the other lots cover them, so any one can be held for inspection.</>}
        </span>
      </Callout>
      {rows.length > 0 && (
        <Card>
          <CardHead title="Lots of this part, in the order to inspect them" note="By the order value that would stop shipping if the lot were held" />
          <div className="card-body table-wrap">
            <table className="table">
              <thead><tr><th>Lot</th><th className="num">Units</th><th>Expires</th><th className="num">Lines that stop</th><th className="num">Value</th><th><span className="sr-only">Action</span></th></tr></thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.lotId ?? c.label} data-testid="hold-row">
                    <td><span className="mono">{c.label}</span></td>
                    <td className="num">{count(c.units)}</td>
                    <td>{c.expires ? shortDate(c.expires) : "-"}</td>
                    <td className="num">{c.lostLines > 0 ? <Chip kind="poor">{count(c.lostLines)}</Chip> : <Chip kind="good">None</Chip>}</td>
                    <td className="num">{c.lostValue > 0 ? money(c.lostValue) : "-"}</td>
                    <td><button className="btn btn-sm" onClick={() => onPick(c.label)} aria-label={`Hold lot ${c.label}`}>Hold this lot</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {(sim.candidateCount ?? 0) > rows.length && <p className="muted small">The {rows.length} most important of {sim.candidateCount} lots.</p>}
          </div>
        </Card>
      )}
    </div>
  );
}

function HoldResult({ sim, onBack }: { sim: HoldSim; onBack: () => void }) {
  const loss = sim.loss!;
  const lot = sim.lot!;
  const gained = sim.gainedCount ?? 0;
  return (
    <div className="stack" data-testid="hold-result">
      <Callout tone={loss.lines > 0 ? "warn" : "ok"}>
        <div className="stack" style={{ gap: 4 }}>
          <strong data-testid="hold-headline">
            {loss.lines > 0
              ? <>Holding {lot.label} stops {plural(loss.lines, "order line")} worth {money(loss.value)}.</>
              : <>Holding {lot.label} costs no order: the other lots cover everything it was feeding.</>}
          </strong>
          <span>{count(lot.units)} units{lot.expires ? `, expire ${shortDate(lot.expires)}` : ""}. {gained > 0 ? `${plural(sim.lostCount ?? 0, "line")} lose their cover and ${plural(gained, "other line")} pick up the stock this lot would have used. ` : ""}Release it and the plan goes back to the first number.</span>
        </div>
      </Callout>
      <div className="stats">
        <Stat label="Orders that can ship" value={`${count(sim.before.coveredOrders)} → ${count(sim.after!.coveredOrders)}`} tone={loss.orders > 0 ? "poor" : "good"} note={loss.orders > 0 ? `${plural(loss.orders, "order")} affected` : "No change"} />
        <Stat label="Order value covered" value={`${money(sim.before.coveredValue)} → ${money(sim.after!.coveredValue)}`} tone={loss.value > 0 ? "poor" : "good"} note={loss.value > 0 ? `-${money(loss.value)}` : "No change"} />
      </div>
      <Changes rows={sim.lost ?? []} total={sim.lostCount ?? 0} label="Order lines that lose their cover" hint="Call these stores first if the hold goes ahead" />
      <div className="row spread">
        <p className="small muted" style={{ maxWidth: 620 }}>{sim.note}</p>
        <button className="btn" onClick={onBack}>Back to all lots</button>
      </div>
    </div>
  );
}

function HoldPanel() {
  const [query] = useSearchParams();
  const { asOf } = useAsOf();
  const items = useItems();
  const [item, setItem] = useState(query.get("item") || "PART002");
  const [lot, setLot] = useState(query.get("lot") || "");
  const [minDays, setMinDays] = useState(21);
  const sim = useHoldSim(item, lot, minDays, asOf);
  const options = useMemo(() => (items.data?.items ?? []).filter((i) => i.type === "Part" || i.id.startsWith("PART")).map((i) => ({ value: i.id, label: i.name, hint: i.id })), [items.data]);
  return (
    <div className="stack">
      <Card>
        <CardHead title="A lot to hold" note="A damaged pallet or a lot waiting for inspection cannot be packed. See which orders lose their cover before you decide." />
        <div className="card-body">
          <div className="row" style={{ alignItems: "flex-end" }}>
            <div style={{ minWidth: 260, flex: "1 1 260px" }}>
              <Combobox label="Part" options={options} value={item} onChange={(v) => { setItem(v); setLot(""); }} placeholder="Type a name or id, for example cookies" />
            </div>
            <Stepper label="Minimum shelf life (days)" value={minDays} min={0} max={120} step={7} onChange={setMinDays} />
          </div>
        </div>
      </Card>
      {sim.isError && <ErrorBox error={sim.error} retry={() => sim.refetch()} />}
      {sim.data?.error ? <Callout tone="bad">{sim.data.message}</Callout>
        : sim.data ? (sim.data.lot ? <HoldResult sim={sim.data} onBack={() => setLot("")} /> : <HoldRanking sim={sim.data} onPick={setLot} />)
        : !sim.isError && <Skeleton height={220} />}
    </div>
  );
}

function DelayResult({ sim }: { sim: DelaySim }) {
  const max = Math.max(1, ...sim.curve.map((c) => c.lostValue));
  const first = sim.firstBreakDays;
  const point = sim.curve.find((c) => c.delayDays === first);
  return (
    <div className="stack" data-testid="delay-result">
      <Callout tone={first == null ? undefined : "warn"}>
        <div className="stack" style={{ gap: 4 }}>
          <strong data-testid="delay-headline">
            {first == null
              ? `${sim.scope.name} can run ${sim.delays[sim.delays.length - 1]} days late without stopping an order that can ship on time today.`
              : `${first === 0 ? "Right away" : `From ${plural(first, "day")} late`}, ${plural(point?.lostOrders ?? 0, "order")} worth ${money(point?.lostValue ?? 0)} can no longer ship on time.`}
          </strong>
          <span>Scope: {sim.scope.name}. Baseline: {plural(sim.baseline.coveredOrders, "order")} of {count(sim.baseline.orders)} can ship by their date with the stock and the shipments on the road.</span>
        </div>
      </Callout>
      <Card>
        <CardHead title="Orders lost by days of delay" note="Open orders due in the next three weeks that ship on time now and would not" />
        <div className="card-body">
          <div className="bars" role="table" aria-label="Value of orders lost by days of delay">
            {sim.curve.map((c) => (
              <div key={c.delayDays} className="bars-row" role="row">
                <span className="label" role="cell">{c.delayDays === 0 ? "On time" : `+${c.delayDays} days`}</span>
                <span role="cell"><Bar value={c.lostValue} max={max} tone={c.lostLines ? "poor" : "good"} /></span>
                <span className="small" role="cell">{c.lostLines ? `${plural(c.lostOrders, "order")}, ${money(c.lostValue)}` : "none"}</span>
              </div>
            ))}
          </div>
        </div>
      </Card>
      {point && point.broken.length > 0 && <Changes rows={point.broken} total={point.lostLines} label={`First orders to break at +${point.delayDays} days`} />}
      <Card>
        <CardHead title="One supplier at a time" note={`Late by ${sim.delays[sim.delays.length - 1]} days, with everyone else on time`} />
        <div className="card-body table-wrap">
          <table className="table">
            <thead><tr><th>Supplier</th><th className="num">Shipments on the road</th><th className="num">Units</th><th>Effect</th></tr></thead>
            <tbody>
              {sim.overview.map((o) => (
                <tr key={o.supplier}>
                  <td><strong>{o.name}</strong></td><td className="num">{count(o.shipmentsOnTheRoad)}</td><td className="num">{count(o.unitsOnTheRoad)}</td>
                  <td>{o.lostLinesAtMax === 0 ? <Chip kind="good">Absorbed by other suppliers</Chip> : <Chip kind="poor">{o.firstBreakDays != null ? `Breaks at +${o.firstBreakDays} d, ` : ""}{money(o.lostValueAtMax)} at risk</Chip>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

function DelayPanel() {
  const { asOf } = useAsOf();
  const suppliers = useSuppliers(asOf);
  const [supplier, setSupplier] = useState("");
  const [minDays, setMinDays] = useState(21);
  const sim = useDelaySim(supplier, minDays, asOf);
  const options = [{ value: "", label: "All suppliers at once", hint: "" }, ...(suppliers.data?.suppliers ?? []).map((s) => ({ value: s.id, label: s.name, hint: s.id }))];
  return (
    <div className="stack">
      <div className="row" style={{ alignItems: "flex-end" }}>
        <div style={{ minWidth: 280, flex: "1 1 280px" }}>
          <Combobox label="Who is late" options={options} value={supplier} onChange={setSupplier} />
        </div>
        <Stepper label="Minimum shelf life (days)" value={minDays} min={0} max={120} step={7} onChange={setMinDays} />
      </div>
      {sim.isError && <ErrorBox error={sim.error} retry={() => sim.refetch()} />}
      {sim.data?.error ? <Callout tone="bad">{sim.data.message}</Callout> : sim.data ? <DelayResult sim={sim.data} /> : !sim.isError && <Skeleton height={260} />}
    </div>
  );
}

function PartShortage({ part, today }: { part: ShortagePart; today: string }) {
  const best = part.sources[0];
  return (
    <Card>
      <CardHead title={`${part.name} (${part.item})`} note={`${plural(part.unitsShort, "unit")} short for ${plural(part.lines, "order line")}, ${money(part.value)} of orders. First needed ${shortDate(part.neededBy)}.`} />
      <div className="card-body stack">
        <p className="small" data-testid="part-verdict">
          {best && best.recoverLines > 0
            ? <>An order placed today with <strong>{best.name}</strong> arrives about {shortDate(best.arrivesTypical ?? "")} and still covers {best.recoverLines} of these lines ({money(best.recoverValue)}).</>
            : <>No supplier can deliver this part in time for the lines due first: the usual lead time is longer than the days left. Chase the shipments already on the road.</>}
        </p>
        {part.sources.length === 0 ? <p className="muted small">No supplier has delivered this part before, so there is no history to rank.</p> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Supplier</th><th className="num">On time</th><th className="num">Lead time</th><th>Arrives if ordered today</th><th className="num">Lines it still covers</th><th><span className="sr-only">Action</span></th></tr></thead>
              <tbody>
                {part.sources.map((s) => (
                  <tr key={s.supplier}>
                    <td>{s.name}<div className="muted small">{plural(s.shipments, "delivery", "deliveries")} of this part</div></td>
                    <td className="num">{s.onTimePct == null ? "-" : `${s.onTimePct}%`}</td>
                    <td className="num">{s.leadDaysTypical == null ? "-" : `${s.leadDaysTypical} days`}<div className="muted small">{s.leadDaysSlow == null ? "" : `${s.leadDaysSlow} when slow`}</div></td>
                    <td>{s.arrivesTypical ? shortDate(s.arrivesTypical) : "-"}</td>
                    <td className="num">{s.recoverLines > 0 ? `${s.recoverLines} (${money(s.recoverValue)})` : "None"}</td>
                    <td>
                      {s.arrivesTypical && (
                        <Link className="btn btn-sm" to={`/whatif?item=${encodeURIComponent(part.item)}&qty=${Math.ceil(part.unitsShort)}&arrives=${s.arrivesTypical}`} aria-label={`Test a receipt from ${s.name}`}>Test this receipt</Link>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="muted small">Today is {shortDate(today)}. Lead time is the days from purchase order to arrival in this supplier's past deliveries of the part; "when slow" is the 9th delivery in 10.</p>
      </div>
    </Card>
  );
}

function ShortagePanel() {
  const { asOf } = useAsOf();
  const meta = useMeta(asOf);
  const [slip, setSlip] = useState(7);
  const [minDays, setMinDays] = useState(21);
  const sim = useShortage(slip, minDays, asOf);
  const today = dateOnly(meta.data?.asOf ?? asOf ?? "2026-12-11");
  const data = sim.data;
  return (
    <div className="stack">
      <div className="row" style={{ alignItems: "flex-end" }}>
        <Stepper label="Shipments on the road run late (days)" value={slip} min={0} max={60} step={1} onChange={setSlip} />
        <Stepper label="Minimum shelf life (days)" value={minDays} min={0} max={120} step={7} onChange={setMinDays} />
      </div>
      {sim.isError && <ErrorBox error={sim.error} retry={() => sim.refetch()} />}
      {data?.error ? <Callout tone="bad">{data.message}</Callout> : data ? (
        <>
          <Callout tone={data.blockedLines ? "warn" : "ok"}>
            <span data-testid="shortage-headline">
              {data.blockedLines
                ? <>If every shipment on the road runs {plural(data.slipDays, "day")} late, <strong>{plural(data.blockedLines, "order line")} worth {money(data.blockedValue)}</strong> cannot ship. Here is what is missing and who could still deliver it.</>
                : <>Nothing is short{data.slipDays ? ` even with every shipment ${plural(data.slipDays, "day")} late` : ""}: stock on hand and the shipments on the road cover every open order line.</>}
            </span>
          </Callout>
          {data.parts.map((p) => <PartShortage key={p.item} part={p} today={today} />)}
          <p className="muted small">{data.note}</p>
        </>
      ) : !sim.isError && <Skeleton height={260} />}
    </div>
  );
}

export function WhatIfPage() {
  const [params, setParams] = useSearchParams();
  const raw = params.get("tab");
  const tab = raw === "delay" || raw === "shortage" || raw === "hold" || raw === "trucks" || raw === "buying" || raw === "promise" ? raw : "receipt";
  return (
    <div className="stack" style={{ gap: 20 }}>
      <PageHead title="What if" lead="Test a decision before you make it. Open store orders are covered oldest ship date first, each from the oldest lot that still has the shelf life it needs on the day it ships. Nothing is reserved or written to SCO." />
      <div role="tablist" className="tabs" aria-label="What-if tools">
        {[["receipt", "A receipt arrives"], ["hold", "Hold a lot"], ["delay", "Shipments run late"], ["shortage", "Fix the shortage"], ["trucks", "Which truck first"], ["buying", "Stop buying"], ["promise", "Can we promise it?"]].map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => setParams(id === "receipt" ? {} : { tab: id })}>{label}</button>
        ))}
      </div>
      {tab === "receipt" ? <ReceiptPanel /> : tab === "hold" ? <HoldPanel /> : tab === "delay" ? <DelayPanel /> : tab === "trucks" ? <TrucksPanel /> : tab === "buying" ? <BuyingPanel /> : tab === "promise" ? <PromisePanel /> : <ShortagePanel />}
    </div>
  );
}
