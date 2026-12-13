"""The bridge between the REST layer and the Python modules: one entry point, JSON in and JSON out."""
from __future__ import annotations

import json

from datetime import timedelta

from . import brief, delivery, humidity, lots, whatif

PRESETS = [
    {"id": "snapshot", "label": "Friday Dec 11, 09:00", "asOf": "2026-12-11 09:00:00",
     "note": "The moment the CrunchCo snapshot was taken"},
    {"id": "monday", "label": "Monday Dec 14, 08:00", "asOf": "2026-12-14 08:00:00",
     "note": "Sam's next Monday morning, on the same data"},
    {"id": "christmas-week", "label": "Monday Dec 21, 08:00", "asOf": "2026-12-21 08:00:00",
     "note": "One week later: more stock inside the three-week window"},
]


def _iris():
    import iris
    return iris


def _config() -> dict:
    get = lambda key: _iris().cls("RushDesk.Config").Get(key)  # noqa: E731
    return {
        "warehouse": get("warehouse"), "minShelfDays": int(get("minShelfDays")),
        "onTimeWatch": float(get("onTimeWatch")), "onTimeWarning": float(get("onTimeWarning")),
        "humidityHigh": float(get("humidityHigh")), "humidityCritical": float(get("humidityCritical")),
        "humidityHours": int(get("humidityHours")), "humidityHorizonHours": int(get("humidityHorizonHours")),
        "clock": get("clock"), "weatherMode": get("weatherMode"),
    }


def _execute(sql, *params):
    return _iris().sql.exec(sql, *params)


def _spells(as_of: str, cfg: dict) -> list[dict]:
    raw = _iris().cls("RushDesk.Humidity.Service").Assess(as_of, cfg["warehouse"])
    return json.loads(raw)


def _peak(as_of: str, cfg: dict):
    spells = _spells(as_of, cfg)
    return max((s["peak"] for s in spells), default=None)


def _int(value, default):
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def handle(name: str, params: dict, as_of: str, cfg: dict, execute=_execute, spells=None) -> dict:
    """Runs one named query. ``spells`` is injectable so the tests need no IRIS."""
    spells = _spells(as_of, cfg) if spells is None and name in ("brief", "humidity") else (spells or [])
    min_days = _int(params.get("minDays"), cfg["minShelfDays"])
    if name == "meta":
        return {"asOf": as_of, "clock": cfg["clock"], "snapshot": PRESETS[0]["asOf"], "presets": PRESETS,
                "warehouse": cfg["warehouse"], "minShelfDays": cfg["minShelfDays"], "weatherMode": cfg["weatherMode"],
                "humidity": {"high": cfg["humidityHigh"], "critical": cfg["humidityCritical"],
                             "hours": cfg["humidityHours"], "horizonHours": cfg["humidityHorizonHours"]},
                "onTime": {"watch": cfg["onTimeWatch"], "warning": cfg["onTimeWarning"]}}
    if name == "brief":
        return brief.build(execute, as_of, {**cfg, "minShelfDays": min_days}, spells)
    if name == "suppliers":
        return {"asOf": as_of, "suppliers": brief.suppliers(execute, as_of, cfg)}
    if name == "supplier":
        found = brief.supplier_detail(execute, params["id"], as_of, cfg)
        return found or {"error": "supplier_not_found", "message": f"No supplier '{params['id']}'."}
    if name == "items":
        return {"items": lots.items(execute, params.get("q", ""))}
    if name == "next-lot":
        _, body = lots.next_lot(execute, params["id"], as_of, min_days, cfg["warehouse"], params.get("peakRh"))
        return body
    if name == "item-lots":
        _, body = lots.item_lots(execute, params["id"], as_of, min_days, cfg["warehouse"], params.get("peakRh"))
        return body
    if name == "expiring":
        return lots.expiring(execute, as_of, _int(params.get("withinDays"), min_days), cfg["warehouse"])
    if name == "pick":
        _, body = lots.pick_list(execute, params["id"], max(1, _int(params.get("qty"), 1)), as_of, min_days, cfg["warehouse"])
        return body
    if name == "simulate-receipt":
        start = brief.day_of(as_of)
        _, body = whatif.simulate_receipt(
            execute, as_of, cfg, params.get("item"), params.get("qty") or 100,
            params.get("arrives") or start.isoformat(), params.get("expires") or (start + timedelta(days=90)).isoformat(),
            min_days, _int(params.get("horizonDays"), whatif.DEFAULT_HORIZON_DAYS),
            str(params.get("inbound")).lower() == "true")
        return body
    if name == "simulate-delay":
        _, body = whatif.stress_delay(execute, as_of, cfg, params.get("supplier") or None, min_days,
                                      _int(params.get("horizonDays"), whatif.DEFAULT_HORIZON_DAYS))
        return body
    if name == "shortage":
        _, body = whatif.shortage(execute, as_of, cfg, min_days, _int(params.get("horizonDays"), whatif.DEFAULT_HORIZON_DAYS),
                                  _int(params.get("slipDays"), 0))
        return body
    if name == "orders":
        return {"asOf": as_of, **brief.sales(execute, as_of)}
    if name == "revenue":
        return {"asOf": as_of, "products": brief.revenue_by_product(execute)}
    if name == "issues":
        return brief.issues(execute)
    if name == "humidity":
        readings = humidity.load_readings(execute, cfg["warehouse"])
        lots_in_stock = humidity.load_lots(execute)
        return {"asOf": as_of, "location": cfg["warehouse"],
                "limits": {"high": cfg["humidityHigh"], "critical": cfg["humidityCritical"], "hours": cfg["humidityHours"],
                           "horizonHours": cfg["humidityHorizonHours"]},
                "series": humidity.chart(readings, as_of), "spells": spells,
                "zones": humidity.zone_summary(lots_in_stock, spells), "readings": len(readings)}
    return {"error": "unknown_query", "message": name}


def call(name: str, params_json: str, as_of: str) -> str:
    """Entry point used by RushDesk.API.Service. Returns the JSON text of the answer."""
    params = json.loads(params_json or "{}")
    cfg = _config()
    if name in ("next-lot", "item-lots") and params.get("withRisk"):
        params["peakRh"] = _peak(as_of, cfg)
    return json.dumps(handle(name, params, as_of, cfg), default=str)


def rebuild_delivery() -> int:
    return delivery.rebuild(_execute, 0)
