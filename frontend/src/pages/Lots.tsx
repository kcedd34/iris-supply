import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useBrief, useExpiring, useItemLots, useItems, useNextLot, usePick } from "../api/hooks";
import type { LotRef } from "../api/types";
import { ExpiryBars } from "../charts/ExpiryBars";
import { count, dayTime, pct, plural, shortDate } from "../lib/format";
import { useAsOf } from "../state/asof";
import { Callout, Card, CardHead, Chip, Empty, ErrorBox, PageHead, Skeleton, Stat } from "../ui/Primitives";
import { Combobox } from "../ui/Combobox";
import { Stepper } from "../ui/Stepper";

const STATE_TEXT: Record<string, string> = { eligible: "Ship", "too-soon": "Too soon", expired: "Expired", empty: "Empty" };

function LotRow({ lot, first }: { lot: LotRef; first?: boolean }) {
  return (
    <tr className={first ? "selected" : ""}>
      <td><span className="mono">{lot.lotLabel}</span></td>
      <td>{shortDate(lot.expires)}</td>
      <td className="num">{lot.daysLeft != null ? lot.daysLeft.toFixed(0) : "-"}</td>
      <td className="num">{count(lot.available)}</td>
      <td>{lot.zone ?? "-"}{lot.bay ? <span className="muted small"> · {lot.bay}</span> : null}</td>
      <td>{lot.humidityRisk ? <Chip kind={lot.humidityRisk}>{lot.humidityRisk}</Chip> : "-"}</td>
      <td><Chip kind={lot.state}>{STATE_TEXT[lot.state]}</Chip></td>
    </tr>
  );
}

function NextLotPanel({ item, minDays }: { item: string; minDays: number }) {
  const { asOf } = useAsOf();
  const next = useNextLot(item, asOf, minDays);
  const lots = useItemLots(item, asOf, minDays);
  if (next.isError) return <ErrorBox error={next.error} retry={() => next.refetch()} />;
  if (!next.data) return <Skeleton height={200} />;
  const d = next.data;
  if (d.error === "item_not_found") return <Callout tone="bad">{d.message}</Callout>;
  return (
    <div className="stack">
      {d.lot ? (
        <Card className="hero-lot">
          <div className="lot-tag" aria-label={`Lot ${d.lot.lotLabel}`}>{d.lot.lotLabel}</div>
          <div>
            <div className="small muted">Pick next for</div>
            <h2 style={{ fontSize: "1.35rem" }}>{d.item.name}</h2>
            <dl className="facts">
              <div className="fact"><dt>Where</dt><dd>{d.lot.zone ?? "-"}{d.lot.bay ? `, bay ${d.lot.bay}` : ""}</dd></div>
              <div className="fact"><dt>Expires</dt><dd>{dayTime(d.lot.expires)}</dd></div>
              <div className="fact"><dt>Shelf life left</dt><dd>{d.lot.daysLeft?.toFixed(0)} days</dd></div>
              <div className="fact"><dt>Available</dt><dd>{count(d.lot.available)} units</dd></div>
              {d.lot.humidityRisk && <div className="fact"><dt>Humidity risk</dt><dd><Chip kind={d.lot.humidityRisk}>{d.lot.humidityRisk}</Chip></dd></div>}
            </dl>
          </div>
        </Card>
      ) : (
        <Callout tone="warn">
          <div className="stack" style={{ gap: 4 }}>
            <strong>No lot can ship.</strong>
            <span>{d.message}</span>
          </div>
        </Callout>
      )}

      <p className="small muted" data-testid="why">
        {plural(d.lotsInStock, "lot")} in stock. Skipped: {plural(d.skipped.expired, "expired lot")}, {plural(d.skipped.tooSoon, "lot")} expiring before {shortDate(d.shippableFrom)} (inside the {d.minShelfDays}-day window), {plural(d.skipped.empty, "empty lot")}.
      </p>

      <Card>
        <CardHead title="All lots of this item" note="In pick order: earliest expiry first" />
        <div className="card-body table-wrap">
          {!lots.data ? <Skeleton height={120} /> : (
            <table className="table">
              <thead><tr><th>Lot</th><th>Expires</th><th className="num">Days left</th><th className="num">Available</th><th>Location</th><th>Damp risk</th><th>Verdict</th></tr></thead>
              <tbody>{lots.data.lots.map((l) => <LotRow key={l.lotId} lot={l} first={l.lotId === d.lot?.lotId} />)}</tbody>
            </table>
          )}
        </div>
      </Card>
    </div>
  );
}

function PickPanel({ minDays }: { minDays: number }) {
  const { asOf } = useAsOf();
  const brief = useBrief(asOf);
  const [basket, setBasket] = useState("PROD002");
  const [qty, setQty] = useState(25);
  const pick = usePick(basket, qty, asOf, minDays);
  const options = (brief.data?.readiness.baskets ?? []).map((b) => ({ value: b.item, label: b.name, hint: b.item }));
  return (
    <div className="stack">
      <div className="row" style={{ alignItems: "flex-end" }}>
        <div style={{ minWidth: 280, flex: "1 1 280px" }}>
          <Combobox label="Basket" options={options} value={basket} onChange={setBasket} />
        </div>
        <Stepper label="Baskets to pack" value={qty} onChange={setQty} step={5} />
      </div>
      {pick.data && pick.data.lines && (
        <Card>
          <CardHead
            title={`Pick list for ${pick.data.quantity} × ${pick.data.basket.name}`}
            note={pick.data.complete ? "Every part is covered by lots that can ship." : `Only ${pick.data.canPack} baskets can be packed from lots that can ship.`}
            right={<Chip kind={pick.data.complete ? "ok" : "short"}>{pick.data.complete ? "Complete" : "Short"}</Chip>}
          />
          <div className="card-body table-wrap">
            <table className="table">
              <thead><tr><th>Part</th><th className="num">Need</th><th>Take from</th><th className="num">Short</th></tr></thead>
              <tbody>
                {pick.data.lines.map((line) => (
                  <tr key={line.item}>
                    <td><strong>{line.name}</strong><div className="muted small">{line.perBasket} per basket</div></td>
                    <td className="num">{count(line.needed)}</td>
                    <td>
                      {line.picks.map((p) => (
                        <div key={p.lotId}><span className="mono">{p.lotLabel}</span> · {count(p.take)} · {p.zone ?? "-"} · exp {shortDate(p.expires)}</div>
                      ))}
                      {line.picks.length === 0 && <span className="muted">No lot can ship</span>}
                    </td>
                    <td className="num">{line.short ? <Chip kind="short">{count(line.short)}</Chip> : "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      {pick.isLoading && <Skeleton height={160} />}
    </div>
  );
}

function ExpiringPanel({ minDays, onPick }: { minDays: number; onPick: (item: string) => void }) {
  const { asOf } = useAsOf();
  const exp = useExpiring(asOf, minDays);
  if (!exp.data) return <Skeleton height={220} />;
  const d = exp.data;
  return (
    <div className="stack">
      <div className="stats">
        <Stat label="Stock at risk" value={pct(d.percentAtRisk)} tone={d.percentAtRisk > 25 ? "poor" : d.percentAtRisk > 10 ? "watch" : "good"} note={`${count(d.expiredUnits + d.expiringUnits)} of ${count(d.totalUnits)} units`} />
        <Stat label="Already expired" value={count(d.expiredUnits)} tone={d.expiredUnits ? "poor" : "good"} note="Pull from the racks" />
        <Stat label={`Expiring within ${d.withinDays} days`} value={count(d.expiringUnits)} tone={d.expiringUnits ? "watch" : "good"} note="Too close to ship to a store" />
      </div>
      <Card>
        <CardHead title="By item" note="Click an item to see its lots" />
        <div className="card-body"><ExpiryBars items={d.items} onPick={onPick} limit={12} /></div>
      </Card>
    </div>
  );
}

export function LotsPage() {
  const { asOf } = useAsOf();
  const [params, setParams] = useSearchParams();
  const items = useItems();
  const tab = params.get("tab") ?? "next";
  const item = params.get("item") ?? "PART003";
  const minDays = parseInt(params.get("minDays") ?? "21", 10) || 21;
  const brief = useBrief(asOf);

  const update = (changes: Record<string, string | undefined>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) (v == null ? next.delete(k) : next.set(k, v));
    setParams(next);
  };

  const options = useMemo(() => (items.data?.items ?? []).map((i) => ({ value: i.id, label: i.name, hint: i.id })), [items.data]);
  const risky = (brief.data?.expiring.items ?? []).slice(0, 5);

  return (
    <div className="stack" style={{ gap: 20 }}>
      <PageHead title="Next lot" lead="Pack the oldest good stock first. A lot is good when it is in stock, not expired, and has at least three weeks of shelf life left." />
      <div role="tablist" className="tabs" aria-label="Lot tools">
        {[["next", "Next lot for an item"], ["pick", "Pack a basket"], ["expiring", "Expiring stock"]].map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => update({ tab: id === "next" ? undefined : id })}>{label}</button>
        ))}
      </div>

      {tab === "next" && (
        <div className="stack">
          <div className="row" style={{ alignItems: "flex-end" }}>
            <div style={{ minWidth: 300, flex: "1 1 300px" }}>
              <Combobox label="Item" options={options} value={item} onChange={(v) => update({ item: v })} placeholder="Type a name or id, for example cookies or PART003" />
            </div>
            <Stepper label="Minimum shelf life (days)" value={minDays} min={0} max={120} step={7} onChange={(v) => update({ minDays: v === 21 ? undefined : String(v) })} />
          </div>
          {risky.length > 0 && (
            <div className="row small">
              <span className="muted">Most stock at risk:</span>
              {risky.map((r) => <button key={r.item} className="btn btn-sm" onClick={() => update({ item: r.item })}>{r.name}</button>)}
            </div>
          )}
          <NextLotPanel item={item} minDays={minDays} />
        </div>
      )}
      {tab === "pick" && <PickPanel minDays={minDays} />}
      {tab === "expiring" && <ExpiringPanel minDays={minDays} onPick={(i) => update({ tab: undefined, item: i })} />}
      {items.isError && <Empty title="Items could not be loaded" />}
    </div>
  );
}
