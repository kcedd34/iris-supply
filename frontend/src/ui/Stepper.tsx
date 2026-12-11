import { useId } from "react";

export function Stepper({ label, value, min = 1, max = 9999, step = 1, onChange }: {
  label: string; value: number; min?: number; max?: number; step?: number; onChange: (value: number) => void;
}) {
  const id = useId();
  const set = (n: number) => onChange(Math.max(min, Math.min(max, Number.isFinite(n) ? n : min)));
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="stepper">
        <button type="button" aria-label={`Decrease ${label}`} onClick={() => set(value - step)}>−</button>
        <input id={id} inputMode="numeric" value={value} onChange={(e) => set(parseInt(e.target.value, 10))} />
        <button type="button" aria-label={`Increase ${label}`} onClick={() => set(value + step)}>+</button>
      </div>
    </div>
  );
}
