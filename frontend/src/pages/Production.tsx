import { useMemo, useState } from "react";
import { useProduction } from "../api/hooks";
import { ErrorBars, fill } from "../charts/ErrorBars";
import { count, plural } from "../lib/format";
import { Callout, Card, CardHead, Chip, Empty, ErrorBox, PageHead, Skeleton, Stat } from "../ui/Primitives";

const WINDOWS: [number, string][] = [[24, "24 hours"], [168, "7 days"], [720, "30 days"]];
const STATE_TONE: Record<string, string> = { running: "good", stopped: "poor", suspended: "watch", troubled: "poor", unknown: "unknown" };

const stamp = (text: string) => (text ? text.replace("T", " ").slice(0, 16) : "-");

export function ProductionPage() {
  const [hours, setHours] = useState(168);
  const { data, isError, error, refetch } = useProduction(hours);
  const points = useMemo(() => (data ? fill(data.buckets, data.serverTime, data.hours, data.bucket) : []), [data]);
  if (isError) return <ErrorBox error={error} retry={() => refetch()} />;
  if (!data) return <Skeleton height={320} />;
  const t = data.totals;
  const busiest = Math.max(1, ...data.items.map((i) => i.errors + i.warnings + i.alerts + i.failedMessages));
  return (
    <div className="stack" style={{ gap: 20 }}>
      <PageHead
        title="Production errors"
        lead="Errors, warnings and alerts logged by the hosts of the Supply Chain Orchestrator production, so a failing feed shows up before a stale screen does."
        right={<div className="seg" role="group" aria-label="Time window">{WINDOWS.map(([h, label]) => <button key={h} aria-pressed={hours === h} onClick={() => setHours(h)}>{label}</button>)}</div>}
      />
      <div className="stats">
        <Stat label="Production" value={<Chip kind={STATE_TONE[data.production.state] ?? "unknown"}>{data.production.state}</Chip>} note={data.production.name} />
        <Stat label="Errors" value={count(t.errors)} tone={t.errors ? "poor" : "good"} note={`last ${WINDOWS.find(([h]) => h === hours)?.[1] ?? `${hours} h`}`} />
        <Stat label="Warnings" value={count(t.warnings)} tone={t.warnings ? "watch" : "good"} />
        <Stat label="Messages in error" value={count(t.failedMessages)} tone={t.failedMessages ? "poor" : "good"} note="Ended in an error status" />
      </div>
      {data.problems?.length > 0 && <Callout tone="warn"><span>Some statistics could not be read: {data.problems.join("; ")}</span></Callout>}
      <Card>
        <CardHead title={`Events per ${data.bucket}`} note="Errors in red, warnings in amber, alerts in blue" />
        <div className="card-body">
          {t.errors + t.warnings + t.alerts === 0 ? <Empty title="Quiet production">Nothing was logged as an error, warning or alert in this window.</Empty> : <ErrorBars points={points} bucket={data.bucket} />}
        </div>
      </Card>
      <Card>
        <CardHead title="By host" note="Every business service, process and operation of the production, noisiest first" />
        <div className="card-body table-wrap">
          <table className="table" data-testid="production-items">
            <thead><tr><th>Host</th><th className="num">Errors</th><th className="num">Warnings</th><th className="num">Failed messages</th><th>Share</th><th>Last event</th></tr></thead>
            <tbody>
              {data.items.map((i) => (
                <tr key={i.name}>
                  <td><strong>{i.name}</strong>{!i.enabled && <span className="muted small"> · disabled</span>}<div className="muted small">{i.className}</div></td>
                  <td className="num">{i.errors ? <Chip kind="poor">{count(i.errors)}</Chip> : "-"}</td>
                  <td className="num">{i.warnings ? <Chip kind="watch">{count(i.warnings)}</Chip> : "-"}</td>
                  <td className="num">{i.failedMessages ? <Chip kind="poor">{count(i.failedMessages)}</Chip> : "-"}</td>
                  <td style={{ minWidth: 90 }}><div className="bar" role="presentation"><span style={{ width: `${(100 * (i.errors + i.warnings + i.alerts + i.failedMessages)) / busiest}%` }} /></div></td>
                  <td className="small" title={i.lastText}>{stamp(i.lastEvent)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <Card>
        <CardHead title="Most frequent messages" note={data.truncated ? "The newest 5,000 events of the window" : `${plural(t.logged, "event")} in the window`} />
        <div className="card-body">
          {data.messages.length === 0 ? <p className="muted">No problem messages in this window.</p> : (
            <ul className="stack" style={{ listStyle: "none", margin: 0, padding: 0, gap: 10 }}>
              {data.messages.map((m) => (
                <li key={m.type + m.text} className="row" style={{ alignItems: "flex-start", flexWrap: "nowrap" }}>
                  <Chip kind={m.type === "Error" ? "poor" : m.type === "Warning" ? "watch" : "info"}>{m.type}</Chip>
                  <div style={{ minWidth: 0 }}><div style={{ overflowWrap: "anywhere" }}>{m.text}</div><div className="muted small">{plural(m.count, "time")}, last {stamp(m.last)} UTC</div></div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>
      <p className="small muted">{data.note} The same numbers are on the IRIS BI dashboard as the <em>Production errors by host</em> widget.</p>
    </div>
  );
}
