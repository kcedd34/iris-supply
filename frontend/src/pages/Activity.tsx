import { useActivity } from "../api/hooks";
import type { ActivityEntry } from "../api/types";
import { count, money, plural } from "../lib/format";
import { Card, CardHead, Chip, Empty, ErrorBox, PageHead, Skeleton, Stat } from "../ui/Primitives";

const KIND: Record<ActivityEntry["kind"], { label: string; chip: string }> = {
  tracked: { label: "Tracked", chip: "watch" },
  done: { label: "Done", chip: "good" },
  reopened: { label: "Reopened", chip: "poor" },
};

export const when = (iso: string): string =>
  new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

function Change({ entry }: { entry: ActivityEntry }) {
  const moved = entry.after.value - entry.before.value;
  return (
    <span>
      {count(entry.before.open)} → <strong>{count(entry.after.open)}</strong> open
      <span className="muted small"> · {money(entry.before.value)} → {money(entry.after.value)}{moved === 0 ? "" : ` (${moved > 0 ? "+" : "-"}${money(Math.abs(moved))})`}</span>
    </span>
  );
}

export function ActivityPage() {
  const log = useActivity();
  const data = log.data;
  return (
    <div className="stack" style={{ gap: 20 }}>
      <PageHead title="Activity" lead="What was tracked, finished or reopened from RushDesk, by whom, and what it did to the open list. Marking an action done also closes its issue in SCO Issue Management." />
      {log.isError && <ErrorBox error={log.error} retry={() => log.refetch()} />}
      {!data ? (!log.isError && <Skeleton height={240} />) : data.entries.length === 0 ? (
        <Empty title="Nothing has changed yet">Open the Monday brief and mark an action done. It shows up here with the open list before and after.</Empty>
      ) : (
        <>
          <div className="stats">
            <Stat label="Marked done" value={count(data.summary.done)} tone="good" note={data.summary.value > 0 ? `${money(data.summary.value)} off the list` : undefined} />
            <Stat label="Tracked" value={count(data.summary.tracked)} />
            <Stat label="Reopened" value={count(data.summary.reopened)} />
          </div>
          <Card>
            <CardHead title="Latest changes" note={`${plural(data.entries.length, "entry", "entries")}${data.total > data.entries.length ? ` of ${data.total}` : ""}, newest first`} />
            <div className="card-body table-wrap">
              <table className="table" data-testid="activity-table">
                <thead><tr><th>When</th><th>Who</th><th>What</th><th>Open list</th></tr></thead>
                <tbody>
                  {data.entries.map((e, i) => (
                    <tr key={`${e.at}-${e.uid}-${i}`} data-testid="activity-row">
                      <td className="nowrap">{when(e.at)}</td>
                      <td>{e.user}</td>
                      <td>
                        <Chip kind={KIND[e.kind].chip}>{KIND[e.kind].label}</Chip>{" "}
                        <span>{e.title}</span>
                        <div className="muted small"><span className="mono">{e.uid}</span>{e.category ? ` · ${e.category}` : ""}{e.value > 0 ? ` · ${money(e.value)} at risk` : ""}</div>
                      </td>
                      <td><Change entry={e} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
          <p className="muted small">{data.note}</p>
        </>
      )}
    </div>
  );
}
