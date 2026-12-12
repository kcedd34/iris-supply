interface Point { t: string; errors: number; warnings: number; alerts: number }

const W = 640;
const PAD = { l: 34, r: 10, t: 10, b: 26 };

/** The buckets from ``hours`` ago until now, with the quiet ones present as zeros. */
export function fill(buckets: Point[], serverTime: string, hours: number, bucket: "hour" | "day"): Point[] {
  const end = new Date(serverTime.replace(" ", "T") + "Z");
  const known = new Map(buckets.map((b) => [b.t, b]));
  const out: Point[] = [];
  const steps = bucket === "hour" ? hours : Math.ceil(hours / 24);
  for (let i = steps - 1; i >= 0; i--) {
    const d = new Date(end.getTime() - i * (bucket === "hour" ? 3600_000 : 86_400_000));
    const key = d.toISOString().slice(0, bucket === "hour" ? 13 : 10).replace("T", " ");
    out.push(known.get(key) ?? { t: key, errors: 0, warnings: 0, alerts: 0 });
  }
  return out;
}

const label = (t: string, bucket: "hour" | "day") => (bucket === "hour" ? `${t.slice(11, 13)}:00` : t.slice(5));

/** Errors, warnings and alerts per hour or per day, stacked. */
export function ErrorBars({ points, bucket, height = 190 }: { points: Point[]; bucket: "hour" | "day"; height?: number }) {
  const top = Math.max(4, ...points.map((p) => p.errors + p.warnings + p.alerts));
  const slot = (W - PAD.l - PAD.r) / Math.max(1, points.length);
  const bw = Math.max(2, Math.min(26, slot - 3));
  const y = (v: number) => PAD.t + (1 - v / top) * (height - PAD.t - PAD.b);
  const every = Math.ceil(points.length / 8);
  const sum = points.reduce((n, p) => n + p.errors + p.warnings + p.alerts, 0);
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${height}`} role="img" aria-label={`${sum} problem events logged, per ${bucket}`}>
      {[0, Math.round(top / 2), top].map((v) => (
        <g key={v}>
          <line className="axis" x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} />
          <text x={PAD.l - 6} y={y(v) + 4} textAnchor="end">{v}</text>
        </g>
      ))}
      {points.map((p, i) => {
        const x = PAD.l + i * slot + (slot - bw) / 2;
        let acc = 0;
        const stack: [string, number, string][] = [["var(--accent)", p.errors, "errors"], ["#d29a1c", p.warnings, "warnings"], ["var(--info)", p.alerts, "alerts"]];
        return (
          <g key={p.t}>
            <title>{`${p.t}: ${p.errors} errors, ${p.warnings} warnings, ${p.alerts} alerts`}</title>
            {stack.map(([color, n, key]) => {
              if (!n) return null;
              const rect = <rect key={key} x={x} y={y(acc + n)} width={bw} height={y(acc) - y(acc + n)} fill={color} rx={1.5} />;
              acc += n;
              return rect;
            })}
            {i % every === 0 && <text x={x + bw / 2} y={height - 8} textAnchor="middle">{label(p.t, bucket)}</text>}
          </g>
        );
      })}
    </svg>
  );
}
