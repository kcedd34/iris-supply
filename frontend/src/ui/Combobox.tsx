import { useEffect, useId, useMemo, useRef, useState } from "react";

export interface Option { value: string; label: string; hint?: string }

/** A searchable list: type to filter, arrows to move, Enter to choose. */
export function Combobox({ label, options, value, onChange, placeholder = "Search…" }: {
  label: string; options: Option[]; value: string | undefined; onChange: (value: string) => void; placeholder?: string;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const current = options.find((o) => o.value === value);

  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return needle ? options.filter((o) => `${o.label} ${o.value} ${o.hint ?? ""}`.toLowerCase().includes(needle)) : options;
  }, [options, query]);

  useEffect(() => {
    const away = (e: MouseEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, []);

  const pick = (option: Option | undefined) => {
    if (!option) return;
    onChange(option.value);
    setOpen(false);
    setQuery("");
  };

  return (
    <div className="field combo" ref={root}>
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        className="input"
        role="combobox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={open && shown[index] ? `${id}-${shown[index].value}` : undefined}
        autoComplete="off"
        placeholder={placeholder}
        value={open ? query : current ? `${current.label}` : ""}
        onFocus={() => { setOpen(true); setQuery(""); setIndex(0); }}
        onClick={() => setOpen(true)}
        onChange={(e) => { setQuery(e.target.value); setIndex(0); setOpen(true); }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setIndex((i) => Math.min(shown.length - 1, i + 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setIndex((i) => Math.max(0, i - 1)); }
          else if (e.key === "Enter" && open) { e.preventDefault(); pick(shown[index]); }
          else if (e.key === "Escape") setOpen(false);
        }}
      />
      {open && (
        <ul className="combo-list" id={`${id}-list`} role="listbox" aria-label={label}>
          {shown.map((o, i) => (
            <li key={o.value} id={`${id}-${o.value}`} role="option" aria-selected={i === index} onMouseEnter={() => setIndex(i)} onMouseDown={(e) => { e.preventDefault(); pick(o); }}>
              <span>{o.label}</span>
              {o.hint && <span className="muted small">{o.hint}</span>}
            </li>
          ))}
          {shown.length === 0 && <li aria-disabled="true">Nothing matches.</li>}
        </ul>
      )}
    </div>
  );
}
