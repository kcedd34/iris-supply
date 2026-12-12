import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useItems, useSuppliers } from "../api/hooks";
import { useAsOf } from "../state/asof";

interface Entry { id: string; label: string; hint: string; go: string }

const PAGES: Entry[] = [
  { id: "p-brief", label: "Monday brief", hint: "Page", go: "/" },
  { id: "p-suppliers", label: "Suppliers", hint: "Page", go: "/suppliers" },
  { id: "p-lots", label: "Next lot", hint: "Page", go: "/lots" },
  { id: "p-humidity", label: "Humidity", hint: "Page", go: "/humidity" },
  { id: "p-orders", label: "Orders and revenue", hint: "Page", go: "/orders" },
  { id: "p-whatif", label: "What if: a receipt or a late shipment", hint: "Page", go: "/whatif" },
  { id: "p-issues", label: "Issues", hint: "Page", go: "/issues" },
  { id: "p-production", label: "Production errors", hint: "Page", go: "/production" },
  { id: "p-api", label: "API and how it works", hint: "Page", go: "/api" },
];

/** Ctrl+K or Cmd+K: jump to a page, a supplier or the next lot of an item. */
export function Palette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const { asOf, to } = useAsOf();
  const suppliers = useSuppliers(asOf);
  const items = useItems();

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((value) => !value);
      } else if (event.key === "Escape") setOpen(false);
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("rushdesk:palette", onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("rushdesk:palette", onOpen);
    };
  }, []);

  useEffect(() => {
    if (open) {
      setQuery("");
      setIndex(0);
      setTimeout(() => input.current?.focus(), 0);
    }
  }, [open]);

  const entries = useMemo<Entry[]>(() => {
    const sup = (suppliers.data?.suppliers ?? []).map((s) => ({ id: `s-${s.id}`, label: s.name, hint: "Supplier", go: `/suppliers?id=${s.id}` }));
    const its = (items.data?.items ?? []).map((i) => ({ id: `i-${i.id}`, label: `${i.name} (${i.id})`, hint: "Next lot", go: `/lots?item=${i.id}` }));
    const needle = query.trim().toLowerCase();
    const all = [...PAGES, ...sup, ...its];
    return (needle ? all.filter((e) => e.label.toLowerCase().includes(needle)) : all.slice(0, 12)).slice(0, 14);
  }, [query, suppliers.data, items.data]);

  if (!open) return null;

  const choose = (entry: Entry | undefined) => {
    if (!entry) return;
    const [path, search] = entry.go.split("?");
    const extra = Object.fromEntries(new URLSearchParams(search ?? ""));
    navigate(to(path, extra));
    setOpen(false);
  };

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label="Command palette">
        <input
          ref={input}
          value={query}
          placeholder="Go to a page, a supplier or an item…"
          aria-label="Search"
          role="combobox"
          aria-expanded="true"
          aria-controls="palette-list"
          aria-activedescendant={entries[index] ? `pal-${entries[index].id}` : undefined}
          onChange={(e) => {
            setQuery(e.target.value);
            setIndex(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setIndex((i) => Math.min(entries.length - 1, i + 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setIndex((i) => Math.max(0, i - 1));
            } else if (e.key === "Enter") choose(entries[index]);
          }}
        />
        <ul id="palette-list" role="listbox">
          {entries.map((entry, i) => (
            <li key={entry.id} id={`pal-${entry.id}`} role="option" aria-selected={i === index} onMouseEnter={() => setIndex(i)} onClick={() => choose(entry)}>
              <span>{entry.label}</span>
              <span className="muted small">{entry.hint}</span>
            </li>
          ))}
          {entries.length === 0 && <li aria-disabled="true">Nothing matches “{query}”.</li>}
        </ul>
        <div className="hint">
          <span><span className="kbd">↑</span> <span className="kbd">↓</span> move</span>
          <span><span className="kbd">Enter</span> open</span>
          <span><span className="kbd">Esc</span> close</span>
        </div>
      </div>
    </div>
  );
}
