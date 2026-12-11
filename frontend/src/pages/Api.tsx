import { useState } from "react";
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
