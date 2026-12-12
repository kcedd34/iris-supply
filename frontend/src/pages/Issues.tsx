import { useIssueActions, useIssues } from "../api/hooks";
import { dayTime } from "../lib/format";
import { Callout, Card, CardHead, Chip, Empty, ErrorBox, PageHead, Skeleton, Stat } from "../ui/Primitives";

const band = (n: number) => (n <= 2 ? "High" : n === 3 ? "Medium" : "Low");

function detail(data: string | null): string | null {
  if (!data) return null;
  try {
    const d = JSON.parse(data) as { start?: string; end?: string; peak?: number; moveFirst?: string[] };
    if (!d.start) return null;
    return `${dayTime(d.start)} to ${dayTime(d.end)}, peak ${d.peak}%. Move first: ${(d.moveFirst ?? []).join(", ") || "-"}.`;
  } catch {
    return null;
  }
}

export function IssuesPage() {
  const { data, isError, error, refetch } = useIssues();
  const issue = useIssueActions();
  if (isError) return <ErrorBox error={error} retry={() => refetch()} />;
  if (!data) return <Skeleton height={300} />;
  return (
    <div className="stack" style={{ gap: 20 }}>
      <PageHead title="Issues" lead="Open issues in SCO Issue Management. Humidity alerts are raised here when a damp spell is forecast, and closed when it passes." />
      <div className="stats">
        <Stat label="Open" value={String(data.open)} />
        <Stat label="High" value={String(data.bySeverity.High)} tone={data.bySeverity.High ? "poor" : "good"} note="Severity 1 and 2" />
        <Stat label="Medium" value={String(data.bySeverity.Medium)} tone={data.bySeverity.Medium ? "watch" : "good"} />
        <Stat label="Closed" value={String(data.closed)} />
      </div>
      <Card>
        <CardHead title="Open issues" note="Most severe first" />
        <div className="card-body">
          {data.items.length === 0 ? <Empty title="No open issues">Refresh the weather on the Humidity page to raise alerts.</Empty> : (
            <ul className="stack" style={{ listStyle: "none", margin: 0, padding: 0 }}>
              {data.items.map((i) => (
                <li key={i.uid} className="row spread" style={{ borderBottom: "1px solid var(--line)", paddingBottom: 12 }}>
                  <div style={{ minWidth: 0 }}>
                    <strong>{i.description}</strong>
                    <div className="small muted">{detail(i.data) ?? i.category}</div>
                    <div className="small muted"><code>{i.uid}</code>{i.source ? ` · ${i.source}` : ""}</div>
                  </div>
                  <div className="row">
                    <Chip kind={band(i.severity)}>{band(i.severity)}</Chip><Chip kind="info">urgency {i.urgency}</Chip>
                    {/^(HUM|RD)-/.test(i.uid) && <button className="btn btn-sm" disabled={issue.close.isPending} onClick={() => issue.close.mutate(i.uid)}>Mark done</button>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>
      <Callout><span>Severity 1 and 2 show as High, 3 as Medium and 4 and 5 as Low, as in SCO.</span></Callout>
    </div>
  );
}
