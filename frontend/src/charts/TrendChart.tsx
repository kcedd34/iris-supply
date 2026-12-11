import { shortDate } from "../lib/format";

interface Props { points: { weekOf: string; onTimePct: number; deliveries: number }[]; watch: number; warning: number; height?: number }

const W = 520;
const PAD = { l: 34, r: 22, t: 10, b: 26 };

/** Weekly on-time rate of one supplier, with the watch and warning lines. */
export function TrendChart({ points, watch, warning, height = 180 }: Props) {
  if (points.length < 2) return <p className="muted small">Not enough weeks to draw a trend.</p>;
  const lo = Math.min(40, ...points.map((p) => p.onTimePct - 5));
  const x = (i: number) => PAD.l + (i / (points.length - 1)) * (W - PAD.l - PAD.r);
  const y = (v: number) => PAD.t + (1 - (v - lo) / (100 - lo)) * (height - PAD.t - PAD.b);
  const line = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.onTimePct).toFixed(1)}`).join(" ");
  const last = points[points.length - 1];
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${height}`} role="img" aria-label={`Weekly on-time rate, latest week ${last.onTimePct.toFixed(0)} percent`}>
      {[lo < 50 ? 50 : lo, 75, 100].map((v) => (
        <g key={v}>
          <line className="axis" x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} />
          <text x={PAD.l - 6} y={y(v) + 4} textAnchor="end">{Math.round(v)}%</text>
        </g>
      ))}
      <line className="limit-warn" x1={PAD.l} x2={W - PAD.r} y1={y(watch)} y2={y(watch)} />
      <line className="limit" x1={PAD.l} x2={W - PAD.r} y1={y(warning)} y2={y(warning)} />
      <path d={line} fill="none" stroke="var(--primary)" strokeWidth={2.2} strokeLinejoin="round" />
      {points.map((p, i) => (
        <g key={p.weekOf}>
          <circle cx={x(i)} cy={y(p.onTimePct)} r={3.5} fill={p.onTimePct < warning ? "var(--accent)" : "var(--primary)"}>
            <title>{`Week of ${shortDate(p.weekOf)}: ${p.onTimePct.toFixed(0)}% on time, ${p.deliveries} deliveries`}</title>
          </circle>
          {i % Math.ceil(points.length / 6) === 0 && <text x={x(i)} y={height - 8} textAnchor="middle">{shortDate(p.weekOf)}</text>}
        </g>
      ))}
    </svg>
  );
}
