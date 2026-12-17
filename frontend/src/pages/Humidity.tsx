import { useState } from "react";
import { useHumidity, useIssues, useKpis, useRefreshWeather } from "../api/hooks";
import type { Spell } from "../api/types";
import { HumidityChart } from "../charts/HumidityChart";
import { count, dayTime, hoursText, pct } from "../lib/format";
import { useAsOf } from "../state/asof";
import { useAuth } from "../state/auth";
import { Bar, Callout, Card, CardHead, Chip, Empty, ErrorBox, PageHead, Skeleton, Stat } from "../ui/Primitives";

function SpellCard({ spell }: { spell: Spell }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="card card-pad stack" style={{ gap: 10 }}>
      <div className="row spread">
        <div>
          <strong>{spell.state === "active" ? "Damp now" : `Starts ${dayTime(spell.start)}`}</strong>
          <div className="muted small">until {dayTime(spell.end)}, {hoursText(spell.hours)} above the limit</div>
        </div>
        <div className="row">
          <Chip kind={spell.label === "Critical" ? "critical" : "watch"}>{spell.label}</Chip>
          <span className="stat-value" style={{ fontSize: "1.5rem" }}>{pct(spell.peak)}</span>
        </div>
      </div>
      <p>{spell.recommendation}</p>
      <div className="row spread small">
        <span className="muted">SCO issue <code>{spell.uid}</code></span>
        <button className="btn btn-sm" aria-expanded={open} onClick={() => setOpen((v) => !v)}>{open ? "Hide lots" : `Show ${spell.lots.length} lots at risk`}</button>
      </div>
      {open && (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Lot</th><th>Product</th><th>Zone</th><th className="num">Units</th><th className="num">Air in zone</th><th>Risk</th></tr></thead>
            <tbody>
              {spell.lots.map((l) => (
                <tr key={l.lotId}>
                  <td className="mono">{`LOT-${l.lotId.replace(/-/g, "").slice(0, 8).toUpperCase()}`}</td>
                  <td>{l.productName}</td>
                  <td>{l.zoneName}{l.bay ? <span className="muted small"> · {l.bay}</span> : null}</td>
                  <td className="num">{count(l.quantity)}</td>
                  <td className="num">{l.zoneRh}%</td>
                  <td><Chip kind={l.label}>{l.label}</Chip></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </li>
  );
}

export function HumidityPage() {
  const { asOf } = useAsOf();
  const { data, isError, error, refetch } = useHumidity(asOf);
  const kpis = useKpis();
  const issues = useIssues();
  const refresh = useRefreshWeather(asOf);
  const { canWrite } = useAuth();
  const damp = kpis.data?.kpis.find((k) => k.kpiName === "RushDeskDampHoursAhead");
  const humidityIssues = (issues.data?.items ?? []).filter((i) => i.category === "Humidity");

  if (isError) return <ErrorBox error={error} retry={() => refetch()} />;
  if (!data) return <div className="stack"><Skeleton height={60} /><Skeleton height={300} /></div>;
  const peak = data.spells.length ? Math.max(...data.spells.map((s) => s.peak)) : null;
  const result = refresh.data;

  return (
    <div className="stack" style={{ gap: 20 }}>
      <PageHead
        title="Humidity"
        lead="Damp air makes cookies go soft and candy canes sticky. RushDesk reads the weather for the warehouse, raises an SCO issue for every damp spell, and says which lots to move."
        right={
          <button className="btn btn-primary" onClick={() => refresh.mutate()} disabled={refresh.isPending || !canWrite}
            title={canWrite ? undefined : "Your account can look but not change anything."}>
            {refresh.isPending ? "Reading the weather…" : "Refresh weather"}
          </button>
        }
      />

      {refresh.isError && <ErrorBox error={refresh.error} />}
      {result && !result.error && (
        <Callout tone="ok">
          <span>
            Read {count(result.readings)} hourly readings from {result.source === "open-meteo" ? "Open-Meteo" : "the recorded series"}.
            Issues: {result.created} new, {result.updated} refreshed, {result.closed} closed.
          </span>
        </Callout>
      )}

      {data.feed && data.feed.status !== "ok" && (
        <Callout tone="warn"><span data-testid="feed-warning"><strong>{data.feed.status === "empty" ? "No weather data." : "The weather feed is behind."}</strong> {data.feed.message}</span></Callout>
      )}

      <div className="stats">
        <Stat label="Peak humidity ahead" value={peak == null ? (data.feed && data.feed.status !== "ok" ? "No data" : "Dry") : pct(peak)} tone={peak == null ? (data.feed && data.feed.status !== "ok" ? "watch" : "good") : peak >= data.limits.critical ? "poor" : "watch"} note={`Alert at ${data.limits.high}%, critical at ${data.limits.critical}%`} />
        <Stat label="Damp spells" value={count(data.spells.length)} tone={data.spells.length ? "watch" : "good"} note={`In the next ${data.limits.horizonHours} hours, or running now`} />
        <Stat label="Damp hours ahead" value={damp?.values?.[0]?.value != null ? String(damp.values[0].value) : "-"} tone="none" note="SCO Business KPI RushDeskDampHoursAhead, all forecast hours" />
        <Stat label="Open humidity issues" value={count(humidityIssues.length)} tone={humidityIssues.length ? "watch" : "good"} note="In SCO Issue Management" />
      </div>

      <Card>
        <CardHead title="Hourly humidity at the warehouse" note={`${data.location}, ${count(data.readings)} readings stored as SCO data${data.feed ? `. Feed: ${data.feed.status === "ok" ? "current" : data.feed.status}.` : ""}`} />
        <div className="card-body">
          <HumidityChart series={data.series} high={data.limits.high} critical={data.limits.critical} asOf={data.asOf} spells={data.spells} />
          <details className="small" style={{ marginTop: 10 }}>
            <summary>View the readings as a table</summary>
            <div className="table-wrap" style={{ maxHeight: 260, overflow: "auto" }} tabIndex={0} role="region" aria-label="Hourly readings, scrollable">
              <table className="table">
                <thead><tr><th>Hour</th><th className="num">Humidity</th><th className="num">Temp °C</th><th>Kind</th></tr></thead>
                <tbody>
                  {data.series.filter((_, i) => i % 3 === 0).map((p) => (
                    <tr key={p.t}><td>{dayTime(p.t)}</td><td className="num">{p.rh.toFixed(0)}%</td><td className="num">{p.temp?.toFixed(0) ?? "-"}</td><td>{p.forecast ? "Forecast" : "Observed"}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </div>
      </Card>

      <div className="grid cols-main" style={{ alignItems: "start" }}>
        <section className="stack" aria-labelledby="spells-h">
          <h2 id="spells-h">Damp spells and what to do</h2>
          {data.spells.length === 0 ? (
            <Card><Empty title="No damp spell ahead">The forecast stays below {data.limits.high}% for {data.limits.hours} hours in a row.</Empty></Card>
          ) : (
            <ul className="stack" style={{ listStyle: "none", margin: 0, padding: 0 }}>{data.spells.map((s) => <SpellCard key={s.uid} spell={s} />)}</ul>
          )}
        </section>
        <Card>
          <CardHead title="Where it gets damp" note={peak != null ? `Air in each zone at the worst peak (${peak.toFixed(0)}% outside)` : "Exposure of each zone to outside air"} />
          <div className="card-body table-wrap">
            <table className="table">
              <thead><tr><th>Zone</th><th>Exposure</th><th className="num">Air</th><th className="num">At risk</th></tr></thead>
              <tbody>
                {data.zones.map((z) => (
                  <tr key={z.zoneId}>
                    <td><strong>{z.zone}</strong><div className="muted small">{z.lots} lots</div></td>
                    <td style={{ minWidth: 90 }}><Bar value={z.exposure * 100} tone={z.exposure > 0.6 ? "poor" : z.exposure > 0.3 ? "watch" : "good"} /></td>
                    <td className="num">{z.zoneRh != null ? `${z.zoneRh}%` : "-"}</td>
                    <td className="num">{z.atRiskLots ? <Chip kind="High">{z.atRiskLots} lots</Chip> : "-"}</td>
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
