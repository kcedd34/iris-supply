"""Purchasing that can wait: parts whose stock and shipments on the road already cover everything the open orders need.

A part is covered when the lots on the shelf that still have the shelf life to ship are at least what the open order
lines due in the horizon need of it, and no order line is blocked for want of that part. Shipments on the road are not
counted: they may still slip. The purchase order lines for a covered part that have not shipped yet can be stopped, or
pushed out, without leaving an order short.
"""
from __future__ import annotations

from collections import defaultdict
from datetime import timedelta
from typing import Callable, Iterable

from . import brief, lots as lots_mod, whatif

OPEN_PURCHASE = ("open", "partialship")
MAX_PARTS = 40
MAX_SUPPLIERS = 10
STRESS_EXTRA_DAYS = 7


def _rows(execute, sql, *params):
    return list(execute(sql, *params))


def demand_by_part(lines: list[dict], boms) -> dict[str, float]:
    need = defaultdict(float)
    for line in lines:
        for part, per in boms.get(line["basket"], []):
            need[part] += per * line["quantity"]
    return need


def open_purchase_lines(execute) -> list[dict]:
    """Purchase order lines still to ship: the ordered quantity less what is already on a supplier shipment."""
    shipped = defaultdict(float)
    for line, qty in _rows(execute, "SELECT purchaseOrderLineId, SUM(quantityShipped) FROM SC_Data.SupplyShipmentLine "
                                    "GROUP BY purchaseOrderLineId"):
        if line:
            shipped[line.lower()] = float(qty or 0)
    out = []
    for uid, order, part, qty, value, status, supplier, due in _rows(
            execute,
            "SELECT pol.uid, pol.purchaseOrderId, pol.productId, pol.quantity, pol.value, po.orderStatus, po.supplierId, "
            "po.requestedDeliveryDate FROM SC_Data.PurchaseOrderLine pol JOIN SC_Data.PurchaseOrder po ON po.uid = pol.purchaseOrderId"):
        if (status or "").lower() not in OPEN_PURCHASE:
            continue
        q = float(qty or 0)
        left = q - shipped.get(uid.lower(), 0.0)
        if left <= 0:
            continue
        out.append({"line": uid, "order": order, "part": part, "supplier": supplier, "left": left,
                    "value": round(float(value or 0) * left / q, 2) if q else 0.0,
                    "due": brief.day_of(due)})
    return out


def covered_purchases(execute: Callable[..., Iterable], as_of: str, cfg: dict, min_days: int | None = None,
                      horizon_days: int = whatif.DEFAULT_HORIZON_DAYS) -> tuple[int, dict]:
    stamp, days, now, lines, boms = whatif._context(execute, as_of, cfg, min_days, horizon_days)
    limit = now + timedelta(days=horizon_days)
    need = demand_by_part(lines, boms)
    on_hand, strict = defaultdict(float), defaultdict(float)
    for entry in whatif.stock_entries(execute, cfg["warehouse"]):
        if entry["expires"] is None or entry["expires"] >= stamp + timedelta(days=days):
            on_hand[entry["part"]] += entry["left"]
        if entry["expires"] is None or entry["expires"] >= stamp + timedelta(days=days + STRESS_EXTRA_DAYS):
            strict[entry["part"]] += entry["left"]
    road = defaultdict(float)
    for entry in whatif.inbound_entries(execute, now):
        if entry["from"] <= limit:
            road[entry["part"]] += entry["left"]
    plan = whatif.allocate(lines, boms, whatif.stock_entries(execute, cfg["warehouse"]), stamp, days)
    blocking = {m["item"] for r in plan if not r["covered"] for m in r["blockedBy"]}
    items = {r[0]: r[1] for r in _rows(execute, "SELECT uid, name FROM SC_Data.Product")}
    suppliers = {r[0]: r[1] for r in _rows(execute, "SELECT uid, name FROM SC_Data.Supplier")}
    by_part = defaultdict(list)
    for line in open_purchase_lines(execute):
        by_part[line["part"]].append(line)
    parts, per_supplier = [], defaultdict(lambda: {"lines": 0, "units": 0.0, "value": 0.0, "parts": set()})
    for part, buying in by_part.items():
        needed, have, coming = need.get(part, 0.0), on_hand.get(part, 0.0), road.get(part, 0.0)
        if have < needed or part in blocking:
            continue
        buying.sort(key=lambda l: (-l["value"], l["line"]))
        safe = strict.get(part, 0.0) >= needed
        for l in buying:
            row = per_supplier[l["supplier"]]
            row["lines"] += 1
            row["units"] += l["left"]
            row["value"] += l["value"]
            row["parts"].add(part)
        parts.append({
            "item": part, "name": items.get(part, part), "demand": round(needed, 2), "onHand": round(have, 2),
            "onTheRoad": round(coming, 2), "surplus": round(have - needed, 2),
            "safe": safe, "stressOnHand": round(strict.get(part, 0.0), 2),
            "reason": ("No open order due in the next %d days needs it." % horizon_days) if needed == 0
                      else "The stock on hand covers the open orders with %s units to spare." % f"{have - needed:,.0f}",
            "lines": len(buying), "units": round(sum(l["left"] for l in buying), 2), "value": round(sum(l["value"] for l in buying), 2),
            "purchaseLines": [{"line": l["line"], "order": l["order"], "supplier": l["supplier"],
                               "supplierName": suppliers.get(l["supplier"], l["supplier"]), "units": round(l["left"], 2),
                               "value": l["value"], "due": l["due"].isoformat() if l["due"] else None}
                              for l in buying[:10]]})
    parts.sort(key=lambda p: (-p["value"], p["item"]))
    callsheet = sorted(({"supplier": sid, "supplierName": suppliers.get(sid, sid), "lines": r["lines"], "units": round(r["units"], 2),
                         "value": round(r["value"], 2), "parts": len(r["parts"])} for sid, r in per_supplier.items()),
                       key=lambda r: (-r["value"], r["supplier"]))
    safe_parts = [p for p in parts if p["safe"]]
    return 200, {"asOf": lots_mod.fmt(stamp), "policy": {"minShelfDays": days, "horizonDays": horizon_days, "stressShelfDays": days + STRESS_EXTRA_DAYS},
                 "summary": {"parts": len(parts), "lines": sum(p["lines"] for p in parts), "units": round(sum(p["units"] for p in parts), 2),
                             "value": round(sum(p["value"] for p in parts), 2),
                             "safeParts": len(safe_parts), "safeValue": round(sum(p["value"] for p in safe_parts), 2)},
                 "parts": parts[:MAX_PARTS], "bySupplier": callsheet[:MAX_SUPPLIERS],
                 "note": "Purchase order lines that have not shipped yet, for parts the stock on hand already covers. Shipments on the road are not counted. "
                         "Demand beyond the horizon is not counted. Nothing is cancelled or written to SCO."}
