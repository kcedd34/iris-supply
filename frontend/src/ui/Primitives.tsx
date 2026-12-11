import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { HttpError } from "../api/client";

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`card ${className}`}>{children}</section>;
}

export function CardHead({ title, note, right }: { title: string; note?: string; right?: ReactNode }) {
  return (
    <div className="card-head">
      <div>
        <h2>{title}</h2>
        {note && <p>{note}</p>}
      </div>
      {right}
    </div>
  );
}

export type Tone = "poor" | "watch" | "good" | "none";

export function Stat({ label, value, note, tone = "none", to }: { label: string; value: ReactNode; note?: ReactNode; tone?: Tone; to?: string }) {
  const body = (
    <>
      <span className="stat-label">{label}</span>
      <span className="stat-value">{value}</span>
      {note && <span className="stat-note">{note}</span>}
    </>
  );
  return to ? (
    <Link to={to} className={`card stat tone-${tone}`}>{body}</Link>
  ) : (
    <div className={`card stat tone-${tone}`}>{body}</div>
  );
}

export function Chip({ kind, children }: { kind: string; children: ReactNode }) {
  return <span className={`chip chip-${kind}`}>{children}</span>;
}

const STATUS_TEXT: Record<string, string> = { good: "On track", watch: "Watch", poor: "Late too often", unknown: "No data" };
export const statusText = (status: string): string => STATUS_TEXT[status] ?? status;

export function StatusChip({ status }: { status: string }) {
  return (
    <Chip kind={status}>
      <span className={`dot dot-${status}`} aria-hidden="true" />
      {statusText(status)}
    </Chip>
  );
}

export function Bar({ value, max = 100, tone = "none" }: { value: number; max?: number; tone?: Tone }) {
  const width = Math.max(0, Math.min(100, max ? (100 * value) / max : 0));
  return (
    <div className={`bar ${tone}`} role="presentation">
      <span style={{ width: `${width}%` }} />
    </div>
  );
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <strong>{title}</strong>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function Skeleton({ height = 90, lines = 1 }: { height?: number; lines?: number }) {
  return (
    <div className="stack" aria-hidden="true">
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className="skeleton" style={{ height }} />
      ))}
    </div>
  );
}

export function Callout({ tone = "info", children }: { tone?: "info" | "warn" | "bad" | "ok"; children: ReactNode }) {
  return <div className={`callout ${tone === "info" ? "" : tone}`} role={tone === "bad" ? "alert" : "status"}>{children}</div>;
}

export function ErrorBox({ error, retry }: { error: unknown; retry?: () => void }) {
  const text = error instanceof HttpError ? error.message : error instanceof Error ? error.message : "Something went wrong.";
  return (
    <Callout tone="bad">
      <div className="stack" style={{ gap: 6 }}>
        <strong>The data could not be loaded.</strong>
        <span>{text}</span>
        {retry && (
          <div>
            <button className="btn btn-sm" onClick={retry}>Try again</button>
          </div>
        )}
      </div>
    </Callout>
  );
}

export function PageHead({ title, lead, right }: { title: string; lead?: ReactNode; right?: ReactNode }) {
  return (
    <header className="row spread" style={{ alignItems: "flex-end", marginBottom: 18 }}>
      <div className="stack" style={{ gap: 6 }}>
        <h1>{title}</h1>
        {lead && <p className="muted" style={{ maxWidth: 720 }}>{lead}</p>}
      </div>
      {right}
    </header>
  );
}
