"""Turns stored humidity readings and the lot placements into damp spells with the lots they put at risk."""
from __future__ import annotations

from datetime import timedelta
from typing import Callable, Iterable

from . import weather

SQL_LOTS = """
SELECT inv.uid, inv.productId, p.name, p.productFamily, inv.quantity, inv.expirationDate,
       z.uid, z.name, z.exposure, s.sensitivity, lp.bay
FROM SC_Data.ProductInventory inv
JOIN SC_Data.Product p ON p.uid = inv.productId
LEFT JOIN SC_Data.LotPlacement lp ON lp.inventoryId = inv.uid
LEFT JOIN SC_Data.WarehouseZone z ON z.uid = lp.zoneId
LEFT JOIN SC_Data.HumiditySensitivity s ON s.uid = p.productFamily
WHERE inv.quantity > 0
"""

SQL_READINGS = """
SELECT observedAt, relativeHumidity, temperatureC, dewPointC, isForecast, readingSource
FROM SC_Data.WarehouseHumidity WHERE locationId = ? ORDER BY observedAt
"""


def load_lots(execute: Callable[..., Iterable]) -> list[dict]:
    """Lots in stock with their zone and the sensitivity of their product family."""
    lots = []
    for r in list(execute(SQL_LOTS)):
        lot_id, product_id, product, family, quantity, expires, zone_id, zone, exposure, sensitivity, bay = r
        if zone_id is None or sensitivity is None:
            continue
        lots.append({
            "lotId": lot_id, "productId": product_id, "productName": product, "family": family,
            "quantity": float(quantity or 0), "expires": str(expires)[:10] if expires else None,
            "zoneId": zone_id, "zoneName": zone, "exposure": float(exposure), "sensitivity": float(sensitivity),
            "bay": bay,
        })
    return lots


def load_readings(execute: Callable[..., Iterable], location: str) -> list[dict]:
    readings = []
    for observed, rh, temp, dew, forecast, source in list(execute(SQL_READINGS, location)):
        readings.append({
            "observedAt": str(observed)[:19].replace("T", " "),
            "relativeHumidity": float(rh),
            "temperatureC": None if temp is None else float(temp),
            "dewPointC": None if dew is None else float(dew),
            "isForecast": int(forecast or 0),
            "source": source,
        })
    return readings


def assess(readings: list[dict], lots: list[dict], as_of: str, cfg: dict, location: str) -> list[dict]:
    """The damp spells that matter at ``as_of``, each with its severity, issue id and the lots to move."""
    found = weather.episodes(readings, cfg["high"], cfg["hours"], cfg["mergeGap"])
    result = []
    for episode in weather.relevant(found, as_of, cfg["horizon"]):
        ranked = weather.rank_lots(lots, episode["peak"], cfg.get("lotLimit", 25))
        result.append({
            **episode,
            **weather.classify(episode, cfg["critical"]),
            "uid": weather.issue_uid(episode, location),
            "lots": ranked,
            "highRiskLots": sum(1 for l in ranked if l["label"] == "High"),
            "recommendation": weather.recommendation(ranked),
        })
    return result


def describe(episode: dict) -> str:
    """The one-line issue description Sam reads in the issue list."""
    when = weather.parse_stamp(episode["start"]).strftime("%a %b %d %H:%M")
    verb = "Humidity is high now" if episode["state"] == "active" else f"Humidity will be high from {when}"
    return (f"{verb}: peak {episode['peak']:.0f}% for {episode['hours']} h. "
            f"{episode['highRiskLots']} lot(s) at high risk.")


def chart(readings: list[dict], as_of: str, back_hours: int = 72, ahead_hours: int = 120) -> list[dict]:
    """The hours drawn on the humidity chart: a few days back and the forecast ahead."""
    now = weather.parse_stamp(as_of)
    low, high = now - timedelta(hours=back_hours), now + timedelta(hours=ahead_hours)
    points = []
    for r in readings:
        moment = weather.parse_stamp(r["observedAt"])
        if low <= moment <= high:
            points.append({"t": r["observedAt"], "rh": r["relativeHumidity"], "temp": r["temperatureC"],
                           "forecast": moment > now})
    return points


def zone_summary(lots: list[dict], spells: list[dict]) -> list[dict]:
    """Per warehouse zone: how damp it gets in the worst spell and how many lots are at risk there."""
    peak = max((s["peak"] for s in spells), default=None)
    zones: dict[str, dict] = {}
    for lot in lots:
        z = zones.setdefault(lot["zoneId"], {"zoneId": lot["zoneId"], "zone": lot["zoneName"], "exposure": lot["exposure"],
                                             "lots": 0, "units": 0.0, "atRiskLots": 0, "atRiskUnits": 0.0})
        z["lots"] += 1
        z["units"] += lot["quantity"]
        if peak is not None and weather.risk_label(weather.lot_risk(lot["sensitivity"], lot["exposure"], peak)) == "High":
            z["atRiskLots"] += 1
            z["atRiskUnits"] += lot["quantity"]
    for z in zones.values():
        z["zoneRh"] = None if peak is None else weather.zone_rh(peak, z["exposure"])
    return sorted(zones.values(), key=lambda z: -z["exposure"])
