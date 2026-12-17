import { useState } from "react";
import { useOpenApi } from "../api/hooks";
import type { OpenApiOperation, OpenApiParam } from "../api/hooks";
import { API, get } from "../api/client";
import { useAsOf } from "../state/asof";
import { Callout, Card, CardHead, PageHead } from "../ui/Primitives";

const SCO_USES = [
  ["Analytics Cube", "SupplierDeliveryCube and WarehouseHumidityCube, built next to the SCO cubes. The supplier KPI reads the first."],
  ["Business KPI", "RushDeskSupplierOnTime, RushDeskLateDeliveries, RushDeskDampHoursAhead and RushDeskPeakHumidity, registered through the SCO KPI API."],
  ["Data Integration", "A weather service, process and operations inside the SCO production. Open-Meteo live, recorded series offline."],
  ["Issue Management", "One issue per damp spell, raised, refreshed and closed through the SCO issue API."],
  ["SCO inventory data", "Lots come from SC_Data.ProductInventory. Zones, placements and contacts extend the data model as custom objects."],
  ["IRIS REST API", "Everything on this site is served by /api/rushdesk. The OpenAPI description is linked below."],
];


const startValue = (p: OpenApiParam, asOf?: string): string => {
  if (p.name === "asOf") return asOf ?? "";
  const v = p.schema?.example ?? p.schema?.default;
  return v == null ? "" : String(v);
};

function Endpoint({ path, op }: { path: string; op: OpenApiOperation }) {
  const { asOf } = useAsOf();
  const params = op.parameters ?? [];
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(params.map((p) => [p.name, startValue(p, asOf)])));
  const [out, setOut] = useState("");
  const [busy, setBusy] = useState(false);
  const route = path.replace(/^\/v1/, "").replace(/\{(\w+)\}/g, (_, n: string) => encodeURIComponent(values[n] ?? ""));
  const query = Object.fromEntries(params.filter((p) => p.in === "query" && values[p.name]).map((p) => [p.name, values[p.name]]));
  const search = new URLSearchParams(query).toString();
  const url = `${API}${route}${search ? `?${search}` : ""}`;
  const missing = params.some((p) => p.in === "path" && !values[p.name]);
  const send = async () => {
    setBusy(true);
    try {
      setOut(JSON.stringify(await get<unknown>(route, query, true), null, 2));
    } catch (error) {
      setOut(String(error instanceof Error ? error.message : error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <details className="endpoint" data-testid="endpoint">
      <summary><span className="verb">GET</span> <code>{path}</code> <span className="muted">{op.summary}</span></summary>
      <div className="stack" style={{ gap: 10, padding: "10px 0 4px" }}>
        {op.description && <p className="small">{op.description}</p>}
        {params.length > 0 && (
          <div className="row" style={{ alignItems: "flex-end" }}>
            {params.map((p) => (
              <div className="field" key={p.name}>
                <label htmlFor={`ep-${path}-${p.name}`}>{p.name}{p.required || p.in === "path" ? " (required)" : ""}</label>
                <input id={`ep-${path}-${p.name}`} className="input" value={values[p.name] ?? ""} title={p.description}
                  onChange={(e) => setValues({ ...values, [p.name]: e.target.value })} />
              </div>
            ))}
          </div>
        )}
        <div className="row"><button className="btn btn-primary btn-sm" onClick={send} disabled={busy || missing}>Send request</button></div>
        <pre className="mono small codebox">curl -s "{window.location.origin}{url}"</pre>
        {out && <pre aria-label={`Response of ${path}`} className="mono small codebox" style={{ maxHeight: 320 }}>{out}</pre>}
      </div>
    </details>
  );
}

function Explorer() {
  const spec = useOpenApi();
  const paths = Object.entries(spec.data?.paths ?? {});
  const readable = paths.filter(([, ops]) => ops.get);
  const writes = paths.filter(([p, ops]) => !ops.get && !p.startsWith("/v1/auth/"));
  return (
    <Card>
      <CardHead title="Every endpoint" note={spec.data ? `${spec.data.info.title} ${spec.data.info.version}. Open one, change the values and send it.` : "Read from the OpenAPI description."} />
      <div className="card-body stack" style={{ gap: 6 }}>
        {spec.isLoading && <p className="muted">Loading the API description…</p>}
        {spec.isError && <p className="muted">The API description could not be loaded.</p>}
        {readable.map(([path, ops]) => <Endpoint key={path} path={path} op={ops.get} />)}
        {writes.length > 0 && (
          <p className="small muted">These routes change SCO, so they are not offered here: {writes.map(([p, o]) => `${Object.keys(o)[0].toUpperCase()} ${p}`).join(", ")}.</p>
        )}
      </div>
    </Card>
  );
}

export function ApiPage() {
  const { asOf } = useAsOf();
  const [item, setItem] = useState("PART003");
  const [days, setDays] = useState("21");
  const [out, setOut] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const url = `${API}/items/${encodeURIComponent(item)}/next-lot?minDays=${days}${asOf ? `&asOf=${encodeURIComponent(asOf)}` : ""}`;

  const run = async () => {
    setBusy(true);
    try {
      const body = await get<unknown>(`/items/${encodeURIComponent(item)}/next-lot`, { minDays: days, asOf }, true);
      setOut(JSON.stringify(body, null, 2));
    } catch (error) {
      setOut(String(error instanceof Error ? error.message : error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack" style={{ gap: 20 }}>
      <PageHead title="API and how it works" lead="The next-expiring lot API, plus what this application uses from Supply Chain Orchestrator." />
      <Card>
        <CardHead title="Try the next-lot API" note="GET /api/rushdesk/v1/items/{id}/next-lot" />
        <div className="card-body stack">
          <div className="row" style={{ alignItems: "flex-end" }}>
            <div className="field"><label htmlFor="api-item">Item id</label><input id="api-item" className="input" value={item} onChange={(e) => setItem(e.target.value.trim())} /></div>
            <div className="field"><label htmlFor="api-days">Minimum shelf life (days)</label><input id="api-days" className="input" value={days} inputMode="numeric" onChange={(e) => setDays(e.target.value.replace(/\D/g, ""))} /></div>
            <button className="btn btn-primary" onClick={run} disabled={busy || !item}>Send request</button>
          </div>
          <pre className="mono small" style={{ margin: 0, background: "var(--surface-2)", padding: 12, borderRadius: 8, overflow: "auto" }}>curl -s "{window.location.origin}{url}"</pre>
          {out && <pre aria-label="Response" className="mono small" style={{ margin: 0, background: "var(--surface-2)", padding: 12, borderRadius: 8, overflow: "auto", maxHeight: 360 }}>{out}</pre>}
          <p className="small"><a href={`${API}/openapi`}>OpenAPI description (JSON)</a></p>
        </div>
      </Card>
      <Explorer />
      <Card>
        <CardHead title="What this uses from Supply Chain Orchestrator" />
        <div className="card-body table-wrap">
          <table className="table">
            <tbody>{SCO_USES.map(([k, v]) => <tr key={k}><td style={{ width: 190 }}><strong>{k}</strong></td><td>{v}</td></tr>)}</tbody>
          </table>
        </div>
      </Card>
      <Callout><span>Rules: a lot can ship when it is in stock, not expired, and expires on or after the as-of date plus the minimum shelf life (three weeks by default).</span></Callout>
    </div>
  );
}
