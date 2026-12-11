import { useMemo, useState } from "react";
import type { HumidityPoint, Spell } from "../api/types";
import { dayTime, parseStamp } from "../lib/format";

interface Props {
  series: HumidityPoint[];
  high: number;
  critical: number;
  asOf: string;
  spells: Pick<Spell, "start" | "end">[];
  height?: number;
  /** Draw on a narrower canvas so the text stays readable in a small card. */
  compact?: boolean;
}

const PAD = { l: 38, r: 12, t: 12, b: 28 };

/** Hourly relative humidity with the alert limits, the damp spells shaded and a marker for "now". */
export function HumidityChart({ series, high, critical, asOf, spells, height = 280, compact = false }: Props) {
  const W = compact ? 520 : 880;
  const [hover, setHover] = useState<number | null>(null);
  const model = useMemo(() => {
    if (!series.length) return null;
    const times = series.map((p) => parseStamp(p.t).getTime());
    const t0 = times[0];
    const t1 = times[times.length - 1];
    const lo = 30;
    const hi = 100;
    const x = (t: number) => PAD.l + ((t - t0) / Math.max(1, t1 - t0)) * (W - PAD.l - PAD.r);
    const y = (v: number) => PAD.t + (1 - (v - lo) / (hi - lo)) * (height - PAD.t - PAD.b);
    const now = parseStamp(asOf).getTime();
    const split = series.findIndex((p) => p.forecast);
    const path = (from: number, to: number) =>
      series.slice(from, to).map((p, i) => `${i === 0 ? "M" : "L"}${x(times[from + i]).toFixed(1)},${y(p.rh).toFixed(1)}`).join(" ");
    const observedEnd = split === -1 ? series.length : split;
    const days: { x: number; label: string }[] = [];
    for (let t = new Date(t0).setHours(24, 0, 0, 0); t <= t1; t += 86_400_000) {
      const d = new Date(t);
      days.push({ x: x(t), label: `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getDay()]} ${d.getDate()}` });
    }
    return {
      times, x, y, nowX: x(now), observed: path(0, Math.min(series.length, observedEnd + 1)),
      forecast: split === -1 ? "" : path(Math.max(0, split - 1), series.length), days, t0, t1,
    };
  }, [series, asOf, height, W]);

  if (!model) return <p className="muted">No readings loaded yet.</p>;
  const { x, y } = model;
  const point = hover != null ? series[hover] : null;
  const onMove = (event: React.MouseEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const px = ((event.clientX - box.left) / box.width) * W;
    const t = model.t0 + ((px - PAD.l) / (W - PAD.l - PAD.r)) * (model.t1 - model.t0);
    let best = 0;
    let gap = Infinity;
    model.times.forEach((time, i) => {
      const d = Math.abs(time - t);
      if (d < gap) {
        gap = d;
        best = i;
      }
    });
    setHover(best);
  };
  const peak = Math.max(...series.map((p) => p.rh));

  return (
    <div>
      <svg
        className="chart"
        viewBox={`0 0 ${W} ${height}`}
        role="img"
        aria-label={`Hourly relative humidity, peak ${peak.toFixed(0)} percent. Limits at ${high} and ${critical} percent. ${spells.length} damp spells shaded.`}
        onMouseMove={onMove}
        onMouseLeave={() => setHover(null)}
      >
        {[40, 60, 80, 100].map((v) => (
          <g key={v}>
            <line className="axis" x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} />
            <text x={PAD.l - 6} y={y(v) + 4} textAnchor="end">{v}%</text>
          </g>
        ))}
        {spells.map((s) => {
          const a = Math.max(model.t0, parseStamp(s.start).getTime());
          const b = Math.min(model.t1, parseStamp(s.end).getTime() + 3_600_000);
          if (b <= a) return null;
          return <rect key={s.start} x={x(a)} y={PAD.t} width={Math.max(2, x(b) - x(a))} height={height - PAD.t - PAD.b} fill="var(--chart-band)" />;
        })}
        <line className="limit-warn" x1={PAD.l} x2={W - PAD.r} y1={y(high)} y2={y(high)} />
        <line className="limit" x1={PAD.l} x2={W - PAD.r} y1={y(critical)} y2={y(critical)} />
        <text x={W - PAD.r - 4} y={y(high) - 4} textAnchor="end">alert {high}%</text>
        <text x={W - PAD.r - 4} y={y(critical) - 4} textAnchor="end">critical {critical}%</text>
        {model.days.map((d) => (
          <text key={d.label} x={d.x} y={height - 8} textAnchor="middle">{d.label}</text>
        ))}
        <path d={model.observed} fill="none" stroke="var(--chart-observed)" strokeWidth={2} strokeLinejoin="round" />
        {model.forecast && <path d={model.forecast} fill="none" stroke="var(--chart-forecast)" strokeWidth={2} strokeDasharray="5 3" strokeLinejoin="round" />}
        <line className="now" x1={model.nowX} x2={model.nowX} y1={PAD.t} y2={height - PAD.b} />
        <text x={model.nowX + 4} y={PAD.t + 10}>now</text>
        {hover != null && point && (
          <g>
            <line className="axis" x1={x(model.times[hover])} x2={x(model.times[hover])} y1={PAD.t} y2={height - PAD.b} />
            <circle cx={x(model.times[hover])} cy={y(point.rh)} r={4} fill={point.forecast ? "var(--chart-forecast)" : "var(--chart-observed)"} />
          </g>
        )}
      </svg>
      <div className="row spread" style={{ minHeight: 28 }}>
        <div className="legend">
          <span><i style={{ background: "var(--chart-observed)" }} />Observed</span>
          <span><i style={{ background: "var(--chart-forecast)" }} />Forecast</span>
          <span><i style={{ background: "var(--chart-band)", height: 10 }} />Damp spell</span>
        </div>
        <div className="small" aria-live="polite">
          {point ? <><strong>{point.rh.toFixed(0)}%</strong> · {dayTime(point.t)}{point.forecast ? " (forecast)" : ""}{point.temp != null ? ` · ${point.temp.toFixed(0)}°C` : ""}</> : <span className="muted">Hover the chart to read an hour</span>}
        </div>
      </div>
    </div>
  );
}
