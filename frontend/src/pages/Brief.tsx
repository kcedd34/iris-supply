import { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { Link } from "react-router-dom";
import { useBrief, useHumidity, useIssueActions } from "../api/hooks";
import type { Action, Brief as BriefData } from "../api/types";
import { HumidityChart } from "../charts/HumidityChart";
import { count, dateOnly, dayTime, hoursText, money, parseStamp, pct, plural } from "../lib/format";
import { howComputed } from "../lib/explain";
import { toneOf } from "../lib/risk";
import { standupText } from "../lib/standup";
import { useAsOf } from "../state/asof";
import { useAuth } from "../state/auth";
import { Bar, Callout, Card, CardHead, Chip, Empty, ErrorBox, PageHead, Skeleton, Stat } from "../ui/Primitives";
import { Icon } from "../ui/Icons";

const KIND_LABEL: Record<string, string> = {
  "call-supplier": "Call a supplier", "short-basket": "Short on stock", humidity: "Damp air", "expired-stock": "Expired stock",
  "late-orders": "Store orders",
};

const READ_ONLY = "Your account can look but not change anything.";

export function greeting(asOf: string): string {
  const hour = parseStamp(asOf).getHours();
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

/** One honest sentence about the state of the week. */
export function headline(data: BriefData): string {
  const poor = data.suppliers.filter((s) => s.status === "poor");
  const parts: string[] = [];
  if (poor.length) parts.push(poor.length === 1 ? `${poor[0].name} is late too often` : `${poor.length} suppliers are late too often`);
  const spell = data.humidity[0];
  if (spell) parts.push(spell.state === "active" ? "the air is damp right now" : `damp air arrives in ${hoursText(spell.startsInHours)}`);
  if (data.expiring.percentAtRisk >= 10) parts.push(`${data.expiring.percentAtRisk.toFixed(0)}% of the stock is expired or inside the shipping window`);
  if (!parts.length) return "Nothing needs you urgently. The numbers are below if you want to look.";
  const text = parts.join("; ");
  return text.charAt(0).toUpperCase() + text.slice(1) + ".";
}

function ActionCard({ action, rank, to }: { action: Action; rank: number; to: (p: string, e?: Record<string, string | undefined>) => string }) {
  const { asOf } = useAsOf();
  const { canWrite } = useAuth();
  const issue = useIssueActions(asOf);
  const [path, search] = action.route.split("?");
  const extra = Object.fromEntries(new URLSearchParams(search ?? ""));
  const done = action.issueStatus === "closed";
  const busy = issue.track.isPending || issue.close.isPending || issue.reopen.isPending;
  const failed = issue.track.error ?? issue.close.error ?? issue.reopen.error;
  const markDone = () => (action.issueStatus === "open" ? issue.close.mutate(action.issueUid) : issue.track.mutate(action.id, { onSuccess: (r) => issue.close.mutate(r.uid) }));
  return (
    <li className={`ticket p${action.priority}${done ? " done" : ""}`} data-testid="action" data-done={done}>
      <div className="ticket-stub" aria-hidden="true">
        <span className="ticket-rank">{done ? "✓" : rank}</span>
      </div>
      <div className="ticket-main">
        <div className="ticket-kind">{KIND_LABEL[action.kind] ?? action.kind}</div>
        <div className="ticket-title">{action.title}</div>
        <p className="ticket-detail">{action.detail}</p>
        {action.decideBy && !done && <p className="small" data-testid="decide-by"><strong>Decide by:</strong> {action.decideBy}</p>}
        {action.who && (
          <div className="who">
            <span><strong>{action.who.name}</strong>, {action.who.role}</span>
            <a href={`tel:${action.who.phone}`}>{action.who.phone}</a>
            <a href={`mailto:${action.who.email}`}>{action.who.email}</a>
          </div>
        )}
        {failed && <p className="small" role="alert" style={{ color: "var(--accent)" }}>{failed.message}</p>}
      </div>
      <div className="ticket-side">
        {done && <span className="stamp" aria-hidden="true">Done</span>}
        {action.valueAtRisk > 0 ? (
          <div className="ticket-value" title={action.valueBasis}>
            <span className="ticket-money">{money(action.valueAtRisk)}</span>
            <span className="small"><strong>at stake</strong></span>
            <span className="ticket-basis">{action.valueBasis}</span>
          </div>
        ) : <span className="ticket-none">No dollar value</span>}
        <div className="ticket-actions">
          {action.who && !done && (
            <a className="btn btn-primary btn-sm" href={`tel:${action.who.phone}`}>
              <Icon.Phone /> Call
            </a>
          )}
          {done ? (
            <button className="btn btn-sm" disabled={busy || !canWrite} title={canWrite ? undefined : READ_ONLY} onClick={() => issue.reopen.mutate(action.issueUid)}>Reopen</button>
          ) : (
            <button className="btn btn-sm" disabled={busy || !canWrite} onClick={markDone} title={canWrite ? "Closes the matching issue in SCO Issue Management" : READ_ONLY}>Mark done</button>
          )}
          <Link className="btn btn-sm" to={to(path, extra)}>Open</Link>
        </div>
      </div>
    </li>
  );
}

/** The sheet that comes out of the printer: the open actions with a box to tick, the person to call and room for notes. */
export function PrintSheet({ data }: { data: BriefData }) {
  const open = data.actions.filter((a) => a.issueStatus !== "closed");
  return (
    <section className="print-only print-sheet" aria-hidden="true" data-testid="print-sheet">
      <h1>Monday brief, {dateOnly(data.asOf)}</h1>
      <p>{headline(data)}</p>
      {open.length === 0 ? <p>Nothing is urgent.</p> : (
        <ol>
          {open.map((a) => (
            <li key={a.id}>
              <span className="print-box" />
              <div>
                <strong>{a.title}</strong>{a.valueAtRisk > 0 ? <span> ({money(a.valueAtRisk)} at stake)</span> : null}
                <div>{a.detail}</div>
                {a.who && <div>Call {a.who.name}, {a.who.role}: {a.who.phone}{a.who.email ? `, ${a.who.email}` : ""}</div>}
                <div className="print-note">Notes</div>
              </div>
            </li>
          ))}
        </ol>
      )}
      <h2>Suppliers, on time</h2>
      <table>
        <tbody>
          {data.suppliers.map((s) => <tr key={s.id}><td>{s.name}</td><td>{pct(s.onTimePct)}</td></tr>)}
        </tbody>
      </table>
    </section>
  );
}

/** True while the browser prints (or the print media is emulated), so the sheet exists only when it is needed. */
export function usePrinting(): boolean {
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    const media = window.matchMedia?.("print");
    const before = () => flushSync(() => setPrinting(true));
    const after = () => setPrinting(false);
    const change = (e: MediaQueryListEvent) => setPrinting(e.matches);
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    media?.addEventListener?.("change", change);
    if (media?.matches) setPrinting(true);
    return () => {
      window.removeEventListener("beforeprint", before);
      window.removeEventListener("afterprint", after);
      media?.removeEventListener?.("change", change);
    };
  }, []);
  return printing;
}

export function BriefPage() {
  const { asOf, to } = useAsOf();
  const printing = usePrinting();
  const brief = useBrief(asOf);
  const humidity = useHumidity(asOf);
  const [all, setAll] = useState(false);
  const [copied, setCopied] = useState(false);

  if (brief.isError) return <ErrorBox error={brief.error} retry={() => brief.refetch()} />;
  if (!brief.data) {
    return (
      <div className="stack">
        <Skeleton height={60} />
        <Skeleton height={110} />
        <Skeleton height={260} />
      </div>
    );
  }
  const data = brief.data;
  const delivered = data.suppliers.reduce((n, s) => n + s.deliveries, 0);
  const onTime = data.suppliers.reduce((n, s) => n + s.onTime, 0);
  const onTimePct = delivered ? (100 * onTime) / delivered : null;
  const peak = data.humidity.length ? Math.max(...data.humidity.map((h) => h.peak)) : null;
  const feed = humidity.data?.feed;
  const feedBad = !!feed && feed.status !== "ok";
  // The first five open tickets, and every ticket already done: a ticket that was just closed stays in view with its stamp.
  const actions = all ? data.actions : [...data.actions.filter((a) => a.issueStatus !== "closed").slice(0, 5), ...data.actions.filter((a) => a.issueStatus === "closed")];
  const copyStandup = async () => {
    const text = standupText(data);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = "monday-brief.txt";
      a.click();
      URL.revokeObjectURL(url);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <>
    <div className="stack screen-only" style={{ gap: 22 }}>
      <PageHead
        title={`${greeting(data.asOf)}, Sam`}
        lead={headline(data)}
      />

      {feedBad && feed && (
        <Callout tone="warn"><span data-testid="feed-warning"><strong>{feed.status === "empty" ? "No weather data." : "The weather feed is behind."}</strong> {feed.message}</span></Callout>
      )}

      <div className="stats" aria-label="Key numbers">
        <Stat label="Deliveries on time" value={pct(onTimePct)} tone={onTimePct == null ? "none" : onTimePct < 80 ? "poor" : onTimePct < 90 ? "watch" : "good"}
          note={`${count(delivered)} delivered, ${count(delivered - onTime)} late`} to={to("/suppliers")} />
        <Stat label="Stock expired or expiring" value={pct(data.expiring.percentAtRisk)} tone={data.expiring.percentAtRisk > 25 ? "poor" : data.expiring.percentAtRisk > 10 ? "watch" : "good"}
          note={`${count(data.expiring.expiredUnits)} expired, ${count(data.expiring.expiringUnits)} within ${data.expiring.withinDays} days`} to={to("/lots")} />
        <Stat label="Late store orders" value={count(data.sales.promisedLate)} tone={data.sales.promisedLate > 0 ? "watch" : "good"}
          note={`${money(data.sales.promisedLateValue)} promised after the requested date, ${count(data.sales.lateOverWeek)} by a week or more`} to={to("/orders")} />
        <Stat label="Peak humidity ahead" value={peak == null ? (feedBad ? "No data" : "Dry") : pct(peak)} tone={peak == null ? (feedBad ? "watch" : "good") : peak >= 90 ? "poor" : "watch"}
          note={data.humidity.length ? plural(data.humidity.length, "damp spell") : feedBad ? "The weather feed is not current" : "No damp spell in the next 72 hours"} to={to("/humidity")} />
        <Stat label="Revenue at risk" value={money(data.readiness.revenueAtRisk)} tone={data.readiness.revenueAtRisk > 0 ? "poor" : "good"}
          note="Baskets that cannot be packed from stock" to={to("/lots")} />
      </div>

      <details className="how" data-testid="how-computed">
        <summary>How these numbers are computed</summary>
        <dl>
          {howComputed(data, feed).map((e) => (
            <div key={e.id}><dt>{e.label}</dt><dd>{e.text}</dd></div>
          ))}
        </dl>
      </details>

      <div className="grid cols-main">
        <section aria-labelledby="todo-h" className="stack" style={{ gap: 12 }}>
          <div className="row spread">
            <h2 id="todo-h">Do these first</h2>
            <div className="row" style={{ gap: 8 }}>
              <button className="btn btn-sm" onClick={copyStandup} data-testid="copy-standup">{copied ? "Copied" : "Copy as text"}</button>
              <button className="btn btn-sm" onClick={() => window.print()} data-testid="print-brief" title="Prints a one-page sheet with a box to tick for each action">Print</button>
              {(all || data.actions.length > actions.length) && (
                <button className="btn btn-sm" onClick={() => setAll((v) => !v)}>{all ? "Show fewer" : `Show all ${data.actions.length}`}</button>
              )}
            </div>
          </div>
          {actions.length ? (
            <ol className="todo" style={{ listStyle: "none", margin: 0, padding: 0 }}>
              {actions.map((a, i) => <ActionCard key={a.id} action={a} rank={i + 1} to={to} />)}
            </ol>
          ) : (
            <Card><Empty title="Nothing is urgent">Suppliers are on time, stock is healthy and the air is dry.</Empty></Card>
          )}
        </section>

        <div className="stack">
          <Card>
            <CardHead title="Suppliers" note="On time, lowest first" right={<Link to={to("/suppliers")}>All suppliers</Link>} />
            <div className="card-body">
              <ul className="bars" style={{ listStyle: "none", margin: 0, padding: 0 }}>
                {data.suppliers.map((s) => (
                  <li key={s.id} className="bars-row">
                    <Link className="row-link label" to={to("/suppliers", { id: s.id })}>{s.name}</Link>
                    <Bar value={s.onTimePct ?? 0} tone={toneOf(s.status)} />
                    <span className="num small"><strong>{pct(s.onTimePct)}</strong></span>
                  </li>
                ))}
              </ul>
            </div>
          </Card>
          <Card>
            <CardHead title="Damp air ahead" note={`Limit ${humidity.data?.limits.high ?? 80}% for ${humidity.data?.limits.hours ?? 6} h or more`} right={<Link to={to("/humidity")}>Details</Link>} />
            <div className="card-body">
              {humidity.data ? (
                <>
                  <HumidityChart series={humidity.data.series} high={humidity.data.limits.high} critical={humidity.data.limits.critical}
                    asOf={humidity.data.asOf} spells={humidity.data.spells} height={200} compact />
                  <ul className="stack" style={{ listStyle: "none", margin: "10px 0 0", padding: 0, gap: 8 }}>
                    {data.humidity.slice(0, 3).map((h) => (
                      <li key={h.uid} className="row spread small">
                        <span>{h.state === "active" ? "Now" : dayTime(h.start)}, {hoursText(h.hours)}</span>
                        <span><Chip kind={h.label === "Critical" ? "critical" : "watch"}>{h.label}</Chip> <strong>{pct(h.peak)}</strong> peak</span>
                      </li>
                    ))}
                    {data.humidity.length === 0 && <li className="muted small">Dry enough. No spell is forecast.</li>}
                  </ul>
                </>
              ) : <Skeleton height={190} />}
            </div>
          </Card>
        </div>
      </div>

      <Card>
        <CardHead title="Can we pack what the stores ordered?" note={`Open store orders due in the next ${data.readiness.horizonDays} days, against stock on the racks`} />
        <div className="card-body table-wrap">
          <table className="table">
            <thead>
              <tr><th>Basket</th><th className="num">Due</th><th className="num">Can pack now</th><th className="num">Short</th><th>Limited by</th><th className="num">At risk</th></tr>
            </thead>
            <tbody>
              {data.readiness.baskets.map((b) => (
                <tr key={b.item}>
                  <td><strong>{b.name}</strong><br /><span className="muted small">{b.item}</span></td>
                  <td className="num">{count(b.overdue + b.next)}</td>
                  <td className="num">{count(b.canBuildNow)}</td>
                  <td className="num">{b.shortBaskets > 0 ? <Chip kind="short">{count(b.shortBaskets)}</Chip> : <Chip kind="ok">Ready</Chip>}</td>
                  <td>{b.limitingPart ? <Link to={to("/lots", { item: b.limitingPart })}>{b.limitingName}</Link> : "-"}</td>
                  <td className="num">{b.revenueAtRisk ? money(b.revenueAtRisk) : "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {data.sales.deliveredLatePct != null && (
        <Callout>
          <span>
            Of {count(data.sales.delivered)} store orders delivered so far, {pct(data.sales.deliveredLatePct)} arrived after the requested date.
          </span>
        </Callout>
      )}
    </div>
    {printing && <PrintSheet data={data} />}
    </>
  );
}
