"""Lot selection: which lot of an item the warehouse should pick next, and what is wrong with the others."""
from __future__ import annotations

from datetime import datetime, timedelta
from typing import Callable, Iterable

from . import weather

SQL_ITEM = "SELECT uid, name, productFamily, type FROM SC_Data.Product WHERE uid = ?"

SQL_ITEMS = (
    "SELECT p.uid, p.name, p.productFamily, p.type FROM SC_Data.Product p "
    "WHERE p.uid IN (SELECT DISTINCT productId FROM SC_Data.ProductInventory) ORDER BY p.uid"
)

SQL_LOTS = """
SELECT inv.uid, inv.productId, inv.quantity, inv.quantityReserved, inv.expirationDate, inv.siteLocationId,
       z.uid, z.name, lp.bay, z.exposure, s.sensitivity
FROM SC_Data.ProductInventory inv
LEFT JOIN SC_Data.LotPlacement lp ON lp.inventoryId = inv.uid
LEFT JOIN SC_Data.WarehouseZone z ON z.uid = lp.zoneId
LEFT JOIN SC_Data.Product p ON p.uid = inv.productId
LEFT JOIN SC_Data.HumiditySensitivity s ON s.uid = p.productFamily
WHERE inv.siteLocationId = ?
"""

SQL_BOM = (
    "SELECT productId, itemId, quantity FROM SC_Data.BOM "
    "WHERE productId = ? AND (isAlternate IS NULL OR isAlternate = 0) ORDER BY itemId"
)

DEFAULT_MIN_DAYS = 21


def parse_ts(text) -> datetime:
    return datetime.strptime(str(text)[:19].replace("T", " "), "%Y-%m-%d %H:%M:%S")


def fmt(moment: datetime) -> str:
    return moment.strftime("%Y-%m-%d %H:%M:%S")


def lot_label(uid: str) -> str:
    return "LOT-" + uid.replace("-", "")[:8].upper()


def _row_to_lot(r) -> dict:
    uid, product, qty, reserved, expires, site, zone_id, zone, bay, exposure, sensitivity = r
    quantity = float(qty or 0)
    held = float(reserved or 0)
    return {
        "lotId": uid, "lotLabel": lot_label(uid), "productId": product, "quantity": quantity, "reserved": held,
        "available": max(0.0, quantity - held), "expires": parse_ts(expires) if expires else None,
        "site": site, "zoneId": zone_id, "zone": zone, "bay": bay,
        "exposure": None if exposure is None else float(exposure),
        "sensitivity": None if sensitivity is None else float(sensitivity),
    }


def load_lots(execute: Callable[..., Iterable], warehouse: str, item: str | None = None) -> list[dict]:
    lots = [_row_to_lot(r) for r in list(execute(SQL_LOTS, warehouse))]
    return [l for l in lots if item is None or l["productId"] == item]


def classify(lot: dict, as_of: datetime, min_days: int) -> str:
    """expired | empty | too-soon | eligible, in that order of precedence."""
    if lot["expires"] is None:
        return "eligible"
    if lot["expires"] <= as_of:
        return "expired"
    if lot["available"] <= 0:
        return "empty"
    if lot["expires"] < as_of + timedelta(days=min_days):
        return "too-soon"
    return "eligible"


def view(lot: dict, as_of: datetime, min_days: int, peak_rh: float | None = None) -> dict:
    """The JSON form of a lot, with its verdict and (when a damp spell is known) its humidity risk."""
    state = classify(lot, as_of, min_days)
    days_left = None if lot["expires"] is None else round((lot["expires"] - as_of).total_seconds() / 86400, 1)
    out = {
        "lotId": lot["lotId"], "lotLabel": lot["lotLabel"], "quantity": lot["quantity"], "reserved": lot["reserved"],
        "available": lot["available"], "expires": None if lot["expires"] is None else fmt(lot["expires"]),
        "daysLeft": days_left, "state": state, "zone": lot["zone"], "bay": lot["bay"],
    }
    if peak_rh is not None and lot["exposure"] is not None and lot["sensitivity"] is not None:
        score = weather.lot_risk(lot["sensitivity"], lot["exposure"], peak_rh)
        out["humidityRisk"] = weather.risk_label(score)
    return out


def item_info(execute: Callable[..., Iterable], item: str) -> dict | None:
    rows = list(execute(SQL_ITEM, item))
    if not rows:
        return None
    uid, name, family, kind = rows[0]
    return {"id": uid, "name": name, "family": family, "type": kind}


def items(execute: Callable[..., Iterable], query: str = "") -> list[dict]:
    found = [{"id": r[0], "name": r[1], "family": r[2], "type": r[3]} for r in list(execute(SQL_ITEMS))]
    if query:
        needle = query.lower()
        found = [i for i in found if needle in i["id"].lower() or needle in (i["name"] or "").lower()
                 or needle in (i["family"] or "").lower()]
    return found


def sort_key(lot: dict):
    """First expired, first out; ties go to the larger lot so the pick finishes in fewer touches."""
    return (lot["expires"] or datetime.max, -lot["available"], lot["lotId"])


def next_lot(execute: Callable[..., Iterable], item: str, as_of: str, min_days: int = DEFAULT_MIN_DAYS,
             warehouse: str = "LOC-WARE-001", peak_rh: float | None = None, alternatives: int = 2) -> tuple[int, dict]:
    """The lot to pick next for ``item``. Returns (http status, body)."""
    info = item_info(execute, item)
    if info is None:
        return 404, {"error": "item_not_found", "message": f"No item with id '{item}'.", "item": item}
    now = parse_ts(as_of)
    lots = sorted(load_lots(execute, warehouse, item), key=sort_key)
    verdicts = [(lot, classify(lot, now, min_days)) for lot in lots]
    eligible = [lot for lot, state in verdicts if state == "eligible" and lot["available"] > 0]
    skipped = {"expired": 0, "tooSoon": 0, "empty": 0}
    for _, state in verdicts:
        key = {"expired": "expired", "too-soon": "tooSoon", "empty": "empty"}.get(state)
        if key:
            skipped[key] += 1
    body = {
        "item": info, "asOf": fmt(now), "minShelfDays": min_days,
        "shippableFrom": fmt(now + timedelta(days=min_days)),
        "lotsInStock": len(lots), "skipped": skipped,
    }
    if not eligible:
        soonest = next((l for l, s in verdicts if s == "too-soon"), None)
        body["error"] = "no_eligible_lot"
        body["message"] = (f"{info['name']} has no lot with at least {min_days} days of shelf life left."
                           + (f" The next lot to expire is {soonest['lotLabel']} on {fmt(soonest['expires'])[:10]}."
                              if soonest else " Nothing is in stock."))
        return 404, body
    chosen, rest = eligible[0], eligible[1:1 + alternatives]
    body["lot"] = view(chosen, now, min_days, peak_rh)
    body["alternatives"] = [view(l, now, min_days, peak_rh) for l in rest]
    return 200, body


def item_lots(execute: Callable[..., Iterable], item: str, as_of: str, min_days: int = DEFAULT_MIN_DAYS,
              warehouse: str = "LOC-WARE-001", peak_rh: float | None = None) -> tuple[int, dict]:
    """Every lot of an item with its verdict, in pick order."""
    info = item_info(execute, item)
    if info is None:
        return 404, {"error": "item_not_found", "message": f"No item with id '{item}'.", "item": item}
    now = parse_ts(as_of)
    lots = sorted(load_lots(execute, warehouse, item), key=sort_key)
    return 200, {"item": info, "asOf": fmt(now), "minShelfDays": min_days,
                 "lots": [view(l, now, min_days, peak_rh) for l in lots]}


def expiring(execute: Callable[..., Iterable], as_of: str, within_days: int = DEFAULT_MIN_DAYS,
             warehouse: str = "LOC-WARE-001") -> dict:
    """Stock that is already expired or will be within ``within_days``, by item, plus the share of total stock."""
    now = parse_ts(as_of)
    names = {i["id"]: i for i in items(execute)}
    totals = {"quantity": 0.0, "expired": 0.0, "expiring": 0.0}
    per_item: dict[str, dict] = {}
    for lot in load_lots(execute, warehouse):
        available = lot["available"]
        totals["quantity"] += available
        if lot["expires"] is None:
            continue
        if lot["expires"] <= now:
            bucket = "expired"
        elif lot["expires"] < now + timedelta(days=within_days):
            bucket = "expiring"
        else:
            continue
        totals[bucket] += available
        row = per_item.setdefault(lot["productId"], {"item": lot["productId"],
                                                      "name": names.get(lot["productId"], {}).get("name"),
                                                      "expired": 0.0, "expiring": 0.0, "lots": 0, "nextExpiry": None})
        row[bucket] += available
        row["lots"] += 1
        stamp = fmt(lot["expires"])
        row["nextExpiry"] = stamp if row["nextExpiry"] is None or stamp < row["nextExpiry"] else row["nextExpiry"]
    at_risk = totals["expired"] + totals["expiring"]
    pct = round(100.0 * at_risk / totals["quantity"], 1) if totals["quantity"] else 0.0
    return {"asOf": fmt(now), "withinDays": within_days, "totalUnits": totals["quantity"],
            "expiredUnits": totals["expired"], "expiringUnits": totals["expiring"], "percentAtRisk": pct,
            "items": sorted(per_item.values(), key=lambda r: -(r["expired"] + r["expiring"]))}


def pick_list(execute: Callable[..., Iterable], basket: str, quantity: int, as_of: str,
              min_days: int = DEFAULT_MIN_DAYS, warehouse: str = "LOC-WARE-001") -> tuple[int, dict]:
    """The lots to pull to pack ``quantity`` baskets of ``basket``, following its bill of materials, oldest first."""
    info = item_info(execute, basket)
    if info is None:
        return 404, {"error": "item_not_found", "message": f"No basket with id '{basket}'.", "item": basket}
    now = parse_ts(as_of)
    components = list(execute(SQL_BOM, basket))
    if not components:
        return 404, {"error": "no_bill_of_materials", "message": f"'{basket}' has no bill of materials.", "item": basket}
    lines, buildable = [], None
    for _, part, per_basket in components:
        need = float(per_basket) * quantity
        part_info = item_info(execute, part) or {"id": part, "name": part}
        remaining, picks = need, []
        for lot in sorted(load_lots(execute, warehouse, part), key=sort_key):
            if classify(lot, now, min_days) != "eligible" or lot["available"] <= 0:
                continue
            take = min(remaining, lot["available"])
            picks.append({**view(lot, now, min_days), "take": take})
            remaining -= take
            if remaining <= 0:
                break
        short = max(0.0, remaining)
        lines.append({"item": part_info["id"], "name": part_info["name"], "perBasket": float(per_basket),
                      "needed": need, "picked": need - short, "short": short, "picks": picks})
        total = sum(p["take"] for p in picks)
        can = int(total // float(per_basket)) if float(per_basket) else 0
        buildable = can if buildable is None else min(buildable, can)
    return 200, {"basket": info, "quantity": quantity, "asOf": fmt(now), "minShelfDays": min_days,
                 "canPack": buildable or 0, "complete": all(l["short"] == 0 for l in lines), "lines": lines}
