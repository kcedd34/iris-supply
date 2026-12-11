import { useAsOf } from "../state/asof";
import { useMeta } from "../api/hooks";
import { dateOnly } from "../lib/format";

/** Chooses the moment every screen is evaluated at. The presets are the story: Friday's snapshot, Monday morning, a week on. */
export function AsOfSwitcher() {
  const { asOf, setAsOf } = useAsOf();
  const { data: meta } = useMeta(asOf);
  const presets = meta?.presets ?? [];
  const current = asOf ?? meta?.asOf ?? "";
  const activeId = presets.find((p) => p.asOf === current || (asOf && p.asOf.startsWith(asOf)))?.id;

  return (
    <div className="asof" role="group" aria-label="Evaluate as of">
      <span className="asof-label">As of</span>
      <div className="seg">
        {presets.map((p) => (
          <button key={p.id} aria-pressed={activeId === p.id} title={p.note} onClick={() => setAsOf(p.id === "snapshot" ? undefined : p.asOf)}>
            {p.label}
          </button>
        ))}
      </div>
      <label className="sr-only" htmlFor="asof-date">Pick a date</label>
      <input
        id="asof-date"
        className="date-input"
        type="date"
        value={dateOnly(current)}
        min="2026-11-20"
        max="2027-01-31"
        onChange={(e) => setAsOf(e.target.value || undefined)}
      />
    </div>
  );
}
