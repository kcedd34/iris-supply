"""What-if planning on top of the open sales orders: would a receipt, or a late supplier, change which orders can ship?

One allocation engine serves both questions. Open order lines are walked in ship-by order; each one takes the
parts of its basket from the lots that are on the shelf (or have arrived) on its ship date and still have the
required shelf life on that date, oldest first. A line is covered only when every part of its basket is found.
"""
from __future__ import annotations

import hashlib
import json
from collections import defaultdict
from datetime import date, datetime, timedelta
from typing import Callable, Iterable

from . import brief, lots as lots_mod

DEFAULT_HORIZON_DAYS = 21
DELAYS = (0, 1, 2, 3, 5, 7, 10, 14)
MAX_CHANGES = 60
FAR = datetime(9999, 12, 31)


def _rows(execute, sql, *params):
    return list(execute(sql, *params))


# ------------------------------------------------------------------------------------------------- loading

def load_boms(execute) -> dict[str, list[tuple[str, float]]]:
    boms = defaultdict(list)
    for basket, part, qty in _rows(execute, "SELECT productId, itemId, quantity FROM SC_Data.BOM "
                                            "WHERE isAlternate IS NULL OR isAlternate = 0 ORDER BY productId, itemId"):
        boms[basket].append((part, float(qty)))
    return boms


def load_lines(execute, now: date, horizon_days: int) -> list[dict]:
    """Open order lines still to ship, with the quantity left, due on or before the horizon."""
    shipped = defaultdict(float)
    for line, qty in _rows(execute, "SELECT salesOrderLineId, SUM(quantityShipped) FROM SC_Data.SalesShipmentLine "
                                    "GROUP BY salesOrderLineId"):
        shipped[line.lower()] = float(qty or 0)
    customers = {r[0]: r[1] for r in _rows(execute, "SELECT uid, name FROM SC_Data.Customer")}
    limit = now + timedelta(days=horizon_days)
    lines = []
    for uid, order, basket, qty, value, ship_by, status, customer in _rows(
            execute,
            "SELECT sol.uid, so.uid, sol.productId, sol.quantity, sol.value, so.requestedShipDate, so.orderStatus, "
            "so.customerId FROM SC_Data.SalesOrderLine sol JOIN SC_Data.SalesOrder so ON so.uid = sol.salesOrderId"):
        if status.lower() not in brief.OPEN_ORDER:
            continue
        q = float(qty or 0)
        remaining = max(0.0, q - shipped.get(uid.lower(), 0.0))
        due = brief.day_of(ship_by)
        if remaining <= 0 or due is None or due > limit:
            continue
        lines.append({"line": uid, "order": order, "customer": customers.get(customer, customer), "basket": basket,
                      "quantity": remaining, "shipBy": due, "value": round(float(value or 0) * remaining / q, 2) if q else 0.0})
    lines.sort(key=lambda l: (l["shipBy"], l["order"], l["line"]))
    return lines


def stock_entries(execute, warehouse: str) -> list[dict]:
    out = []
    for lot in lots_mod.load_lots(execute, warehouse):
        if lot["available"] > 0:
            out.append({"part": lot["productId"], "label": lot["lotLabel"], "lotId": lot["lotId"], "left": lot["available"],
                        "from": date.min, "expires": lot["expires"], "source": "stock"})
    return out


def inbound_entries(execute, now: date) -> list[dict]:
    """Parts on the road. Their shelf life is not in the data, so they are treated as fresh on arrival."""
    out = []
    for ship, part, qty, eta, supplier in _rows(
            execute,
            "SELECT s.uid, ssl.productId, ssl.quantityShipped, s.estimatedTimeOfArrival, s.supplierId "
            "FROM SC_Data.SupplyShipmentLine ssl JOIN SC_Data.SupplyShipment s ON s.uid = ssl.supplyShipmentId "
            "WHERE s.actualTimeOfArrival IS NULL"):
        arrive = brief.day_of(eta)
        out.append({"part": part, "label": f"Shipment {ship[:8]}", "shipment": ship, "left": float(qty or 0),
                    "from": max(arrive, now) if arrive else now, "expires": None, "source": "inbound", "supplier": supplier,
                    "eta": arrive})
    return out


def delayed(entries: list[dict], supplier: str | None, days: int) -> list[dict]:
    """The same entries with one supplier's shipments (or everyone's when ``supplier`` is None) ``days`` later."""
    return [{**e, "from": e["from"] + timedelta(days=days)} if supplier in (None, e["supplier"]) else e for e in entries]


# ------------------------------------------------------------------------------------------------ engine

def allocate(lines: list[dict], boms, supply: list[dict], as_of: datetime, min_days: int) -> list[dict]:
    """Walks the lines in order and covers each one whole or not at all. ``supply`` is copied, never mutated."""
    pool = defaultdict(list)
    for entry in supply:
        pool[entry["part"]].append({**entry})
    for entries in pool.values():
        entries.sort(key=lambda e: (e["expires"] or FAR, e["from"], e["label"]))
    out = []
    for line in lines:
        ship_day = max(line["shipBy"], as_of.date())
        moment = datetime.combine(ship_day, as_of.time())
        components = boms.get(line["basket"], [])
        taken, missing = [], []
        for part, per in components:
            need = per * line["quantity"]
            for entry in pool.get(part, []):
                if need <= 0:
                    break
                if entry["left"] <= 0 or entry["from"] > ship_day:
                    continue
                if entry["expires"] is not None and entry["expires"] < moment + timedelta(days=min_days):
                    continue
                already = sum(t[2] for t in taken if t[0] is entry)
                take = min(need, entry["left"] - already)
                if take > 0:
                    taken.append((entry, part, take))
                    need -= take
            if need > 1e-9:
                missing.append({"item": part, "short": round(need, 2)})
        covered = bool(components) and not missing
        if covered:
            for entry, _, take in taken:
                entry["left"] -= take
        out.append({**line, "covered": covered, "shipDay": ship_day,
                    "blockedBy": missing if components else [{"item": line["basket"], "short": line["quantity"]}],
                    "used": [{"part": p, "label": e["label"], "source": e["source"], "quantity": q}
                             for e, p, q in taken] if covered else []})
    return out


def totals(result: list[dict]) -> dict:
    covered = [r for r in result if r["covered"]]
    return {"lines": len(result), "coveredLines": len(covered),
            "orders": len({r["order"] for r in result}), "coveredOrders": len({r["order"] for r in covered}),
            "baskets": round(sum(r["quantity"] for r in result)), "coveredBaskets": round(sum(r["quantity"] for r in covered)),
            "value": round(sum(r["value"] for r in result), 2), "coveredValue": round(sum(r["value"] for r in covered), 2)}


def _change(r: dict) -> dict:
    return {"order": r["order"], "customer": r["customer"], "basket": r["basket"], "quantity": r["quantity"],
            "shipBy": r["shipBy"].isoformat(), "value": r["value"]}


def _by_line(result: list[dict]) -> dict[str, dict]:
    return {r["line"]: r for r in result}


def _context(execute, as_of: str, cfg: dict, min_days: int | None, horizon_days: int):
    stamp = lots_mod.parse_ts(as_of if len(as_of) > 10 else as_of + " 00:00:00")
    days = cfg["minShelfDays"] if min_days is None else min_days
    now = stamp.date()
    return stamp, days, now, load_lines(execute, now, horizon_days), load_boms(execute)


# ------------------------------------------------------------------------------------------------ receipt

def _date_arg(value, name: str) -> date:
    try:
        return datetime.strptime(str(value)[:10], "%Y-%m-%d").date()
    except (TypeError, ValueError):
        raise ValueError(f"{name} must look like 2026-12-18") from None


def receipt_verdict(arrives: date, expires: date, min_days: int) -> dict:
    """Whether the lot is usable and for how long, by the same rule as the lot picker (the boundary day ships)."""
    last_ship = expires - timedelta(days=min_days)
    if last_ship < arrives:
        return {"usable": False, "boundary": False, "usableFrom": None, "usableUntil": None,
                "reason": f"It arrives on {arrives} with {(expires - arrives).days} days left, "
                          f"under the {min_days} days a lot needs to ship."}
    boundary = last_ship == arrives
    return {"usable": True, "boundary": boundary, "usableFrom": arrives.isoformat(), "usableUntil": last_ship.isoformat(),
            "reason": (f"It has exactly {min_days} days left on arrival, so it ships that day only." if boundary
                       else f"It can be shipped from {arrives} until {last_ship}.")}


def simulate_receipt(execute: Callable[..., Iterable], as_of: str, cfg: dict, item: str, quantity, arrives,
                     expires, min_days: int | None = None, horizon_days: int = DEFAULT_HORIZON_DAYS,
                     include_inbound: bool = False) -> tuple[int, dict]:
    """Covers the open orders twice, without and with a hypothetical receipt, and reports what changes.

    By default the plan counts the stock on hand only; ``include_inbound`` adds the shipments already on the road.
    """
    if not item:
        return 400, {"error": "bad_request", "message": "item is required, for example PART001"}
    info = lots_mod.item_info(execute, item)
    if info is None:
        return 404, {"error": "item_not_found", "message": f"No item with id '{item}'.", "item": item}
    try:
        qty = float(quantity)
        arrive_day, expire_day = _date_arg(arrives, "arrives"), _date_arg(expires, "expires")
    except ValueError as err:
        message = str(err) if "must look" in str(err) else "quantity must be a number"
        return 400, {"error": "bad_request", "message": message}
    if qty <= 0:
        return 400, {"error": "bad_request", "message": "quantity must be greater than zero"}
    stamp, days, now, lines, boms = _context(execute, as_of, cfg, min_days, horizon_days)
    base_supply = stock_entries(execute, cfg["warehouse"]) + (inbound_entries(execute, now) if include_inbound else [])
    receipt = {"part": item, "label": "Receipt", "left": qty, "from": arrive_day,
               "expires": datetime.combine(expire_day, stamp.time()), "source": "receipt"}
    before = allocate(lines, boms, base_supply, stamp, days)
    after = allocate(lines, boms, base_supply + [receipt], stamp, days)
    old, new = _by_line(before), _by_line(after)
    gained = [new[k] for k in new if new[k]["covered"] and not old[k]["covered"]]
    lost = [new[k] for k in new if old[k]["covered"] and not new[k]["covered"]]
    used = sum(u["quantity"] for r in after for u in r["used"] if u["source"] == "receipt")
    verdict = receipt_verdict(arrive_day, expire_day, days)
    minimum = minimum_quantity(lines, boms, base_supply, receipt, stamp, days, [r["line"] for r in gained], qty)
    body = {
        "asOf": lots_mod.fmt(stamp), "item": info,
        "policy": {"minShelfDays": days, "horizonDays": horizon_days, "includeInbound": include_inbound},
        "receipt": {"item": item, "quantity": qty, "arrives": arrive_day.isoformat(), "expires": expire_day.isoformat()},
        "verdict": verdict, "usedUnits": used, "unusedUnits": max(0.0, qty - used), "minimum": minimum,
        "before": totals(before), "after": totals(after),
        "gain": {"orders": len({r["order"] for r in gained} - {r["order"] for r in lost}),
                 "lines": len(gained) - len(lost), "value": round(sum(r["value"] for r in gained) - sum(r["value"] for r in lost), 2)},
        "gained": [_change(r) for r in gained[:MAX_CHANGES]], "gainedCount": len(gained),
        "lost": [_change(r) for r in lost[:MAX_CHANGES]], "lostCount": len(lost),
        "stillBlocked": _still_blocked(after, item),
    }
    body["receiptId"] = receipt_id(body)
    body["note"] = ("A read-only simulation on the stock and open orders at the as-of moment. "
                    "Nothing is reserved, shipped or written to SCO.")
    return 200, body


def minimum_quantity(lines, boms, base_supply, receipt, stamp, days, wanted: list[str], quantity: float) -> dict | None:
    """The fewest units of the receipt that still cover every line the full receipt gained.

    Answers "how much of the truck must be unloaded and picked first". Whole units, found by halving the range; the
    result is checked, so a plan that is not monotonic never reports a quantity that does not work.
    """
    if not wanted:
        return None
    top = max(1, int(-(-quantity // 1)))
    goal = set(wanted)

    def works(units: int) -> bool:
        result = allocate(lines, boms, base_supply + [{**receipt, "left": float(units)}], stamp, days)
        return goal <= {r["line"] for r in result if r["covered"]}

    if not works(top):
        return {"units": top, "saved": 0, "lines": len(goal)}
    low, high = 1, top
    while low < high:
        mid = (low + high) // 2
        if works(mid):
            high = mid
        else:
            low = mid + 1
    return {"units": low, "saved": max(0, top - low), "lines": len(goal)}


def _still_blocked(result: list[dict], item: str) -> dict:
    """What still stops the uncovered lines, as a count per part, so the user sees the next bottleneck."""
    counts = defaultdict(int)
    for r in result:
        if not r["covered"]:
            for m in r["blockedBy"]:
                counts[m["item"]] += 1
    top = sorted(counts.items(), key=lambda kv: (-kv[1], kv[0]))[:5]
    return {"lines": sum(1 for r in result if not r["covered"]), "byPart": [{"item": k, "lines": v} for k, v in top]}


def receipt_id(body: dict) -> str:
    """A short fingerprint of the inputs and the outcome, so a downloaded receipt can be matched to a rerun."""
    core = {k: body[k] for k in ("asOf", "policy", "receipt", "before", "after", "gain")}
    return "RCT-" + hashlib.sha256(json.dumps(core, sort_keys=True, default=str).encode()).hexdigest()[:10].upper()


# ------------------------------------------------------------------------------------------------- hold a lot

MAX_CANDIDATES = 40


def _without_lot(supply: list[dict], item: str, entry: dict) -> list[dict]:
    return [e for e in supply if e is not entry]


def _hold_effect(before: list[dict], after: list[dict]) -> dict:
    old, new = _by_line(before), _by_line(after)
    lost = [new[k] for k in new if old[k]["covered"] and not new[k]["covered"]]
    gained = [new[k] for k in new if new[k]["covered"] and not old[k]["covered"]]
    return {"lost": lost, "gained": gained, "lostOrders": len({r["order"] for r in lost}),
            "lostValue": round(sum(r["value"] for r in lost) - sum(r["value"] for r in gained), 2)}


def simulate_hold(execute: Callable[..., Iterable], as_of: str, cfg: dict, item: str, lot: str | None = None,
                  min_days: int | None = None, horizon_days: int = DEFAULT_HORIZON_DAYS,
                  include_inbound: bool = False) -> tuple[int, dict]:
    """What happens to the open orders if one lot is put on quality hold (an inspection, a damaged pallet).

    With ``lot`` the answer is the orders that lose their cover. Without it, every lot of the item is tried and ranked
    by the value that would be lost, which is the order to inspect them in.
    """
    if not item:
        return 400, {"error": "bad_request", "message": "item is required, for example PART001"}
    info = lots_mod.item_info(execute, item)
    if info is None:
        return 404, {"error": "item_not_found", "message": f"No item with id '{item}'.", "item": item}
    stamp, days, now, lines, boms = _context(execute, as_of, cfg, min_days, horizon_days)
    supply = stock_entries(execute, cfg["warehouse"]) + (inbound_entries(execute, now) if include_inbound else [])
    entries = [e for e in supply if e["part"] == item and e["source"] == "stock"]
    before = allocate(lines, boms, supply, stamp, days)
    body = {"asOf": lots_mod.fmt(stamp), "item": info,
            "policy": {"minShelfDays": days, "horizonDays": horizon_days, "includeInbound": include_inbound},
            "before": totals(before),
            "note": "A read-only simulation. Nothing is reserved, held or written to SCO."}
    if lot:
        entry = next((e for e in entries if lot in (e["label"], e.get("lotId"))), None)
        if entry is None:
            return 404, {"error": "lot_not_found", "message": f"Item {item} has no lot '{lot}' in stock.", "item": item, "lot": lot}
        after = allocate(lines, boms, _without_lot(supply, item, entry), stamp, days)
        effect = _hold_effect(before, after)
        body.update({
            "lot": {"label": entry["label"], "lotId": entry.get("lotId"), "units": entry["left"],
                    "expires": None if entry["expires"] is None else lots_mod.fmt(entry["expires"])},
            "after": totals(after),
            "loss": {"orders": effect["lostOrders"], "lines": len(effect["lost"]) - len(effect["gained"]), "value": effect["lostValue"]},
            "lost": [_change(r) for r in effect["lost"][:MAX_CHANGES]], "lostCount": len(effect["lost"]),
            "gainedCount": len(effect["gained"]),
            "stillBlocked": _still_blocked(after, item),
        })
        return 200, body
    ranked = []
    for entry in entries:
        effect = _hold_effect(before, allocate(lines, boms, _without_lot(supply, item, entry), stamp, days))
        ranked.append({"label": entry["label"], "lotId": entry.get("lotId"), "units": entry["left"],
                       "expires": None if entry["expires"] is None else lots_mod.fmt(entry["expires"]),
                       "lostLines": len(effect["lost"]) - len(effect["gained"]), "lostOrders": effect["lostOrders"],
                       "lostValue": effect["lostValue"]})
    ranked.sort(key=lambda c: (-c["lostValue"], -c["lostLines"], c["label"]))
    body["candidates"] = ranked[:MAX_CANDIDATES]
    body["candidateCount"] = len(ranked)
    return 200, body


# ------------------------------------------------------------------------------------------------- which truck first

MAX_TRUCKS = 40


def rank_trucks(execute: Callable[..., Iterable], as_of: str, cfg: dict, min_days: int | None = None,
                horizon_days: int = DEFAULT_HORIZON_DAYS) -> tuple[int, dict]:
    """Which shipment on the road is worth a phone call: each one is added to the stock on hand, alone, and the open
    orders it newly covers are counted. The list is ordered by the value it frees, then by orders and arrival."""
    stamp, days, now, lines, boms = _context(execute, as_of, cfg, min_days, horizon_days)
    stock = stock_entries(execute, cfg["warehouse"])
    inbound = inbound_entries(execute, now)
    before = allocate(lines, boms, stock, stamp, days)
    old = _by_line(before)
    names = {r[0]: r[1] for r in _rows(execute, "SELECT uid, name FROM SC_Data.Supplier")}
    trucks = defaultdict(list)
    for entry in inbound:
        trucks[entry["shipment"]].append(entry)
    ranked = []
    for shipment, entries in trucks.items():
        new = _by_line(allocate(lines, boms, stock + entries, stamp, days))
        gained = [new[k] for k in new if new[k]["covered"] and not old[k]["covered"]]
        lost = [new[k] for k in new if old[k]["covered"] and not new[k]["covered"]]
        eta = max((e["eta"] for e in entries if e["eta"]), default=None)
        parts = defaultdict(float)
        for e in entries:
            parts[e["part"]] += e["left"]
        supplier = entries[0]["supplier"]
        ranked.append({
            "shipment": shipment, "label": entries[0]["label"], "supplier": supplier, "supplierName": names.get(supplier, supplier),
            "eta": eta.isoformat() if eta else None, "daysLate": max(0, (now - eta).days) if eta else 0,
            "parts": [{"item": k, "quantity": v} for k, v in sorted(parts.items())],
            "gainOrders": len({r["order"] for r in gained} - {r["order"] for r in lost}),
            "gainLines": len(gained) - len(lost), "gainValue": round(sum(r["value"] for r in gained) - sum(r["value"] for r in lost), 2),
            "displacedLines": len(lost)})
    ranked.sort(key=lambda t: (-t["gainValue"], -t["gainOrders"], t["eta"] or "9999", t["shipment"]))
    helpful = [t for t in ranked if t["gainLines"] > 0]
    return 200, {"asOf": lots_mod.fmt(stamp), "policy": {"minShelfDays": days, "horizonDays": horizon_days},
                 "baseline": totals(before), "tried": len(ranked), "helpful": len(helpful),
                 "trucks": helpful[:MAX_TRUCKS],
                 "note": "Each shipment is tested alone on top of the stock on hand. Nothing is reserved, shipped or written to SCO."}


# --------------------------------------------------------------------------------------------- delay test

def _curve(stamp, days, lines, boms, stock, inbound, supplier, delays) -> list[dict]:
    curve, base = [], None
    for d in delays:
        result = allocate(lines, boms, stock + delayed(inbound, supplier, d), stamp, days)
        t = totals(result)
        if base is None:
            base = _by_line(result)
        broken = [r for r in result if not r["covered"] and base[r["line"]]["covered"]]
        curve.append({"delayDays": d, "coveredLines": t["coveredLines"], "coveredValue": t["coveredValue"],
                      "coveredBaskets": t["coveredBaskets"], "lostLines": len(broken),
                      "lostValue": round(sum(r["value"] for r in broken), 2),
                      "lostOrders": len({r["order"] for r in broken}), "broken": [_change(r) for r in broken[:10]]})
    return curve


def _first_break(curve: list[dict]) -> int | None:
    return next((c["delayDays"] for c in curve if c["lostLines"] > 0), None)


def stress_delay(execute: Callable[..., Iterable], as_of: str, cfg: dict, supplier: str | None = None,
                 min_days: int | None = None, horizon_days: int = DEFAULT_HORIZON_DAYS,
                 delays: tuple[int, ...] = DELAYS) -> tuple[int, dict]:
    """How many days late the shipments on the road can run before an order that can ship on time no longer can.

    ``supplier`` limits the delay to one supplier; without it every shipment on the road is late.
    """
    names = {r[0]: r[1] for r in _rows(execute, "SELECT uid, name FROM SC_Data.Supplier")}
    if supplier and supplier not in names:
        return 404, {"error": "supplier_not_found", "message": f"No supplier '{supplier}'."}
    stamp, days, now, lines, boms = _context(execute, as_of, cfg, min_days, horizon_days)
    stock, inbound = stock_entries(execute, cfg["warehouse"]), inbound_entries(execute, now)
    baseline = allocate(lines, boms, stock + inbound, stamp, days)
    worst_day = delays[-1]
    overview = []
    for sid in sorted(names):
        mine = [e for e in inbound if e["supplier"] == sid]
        end = _curve(stamp, days, lines, boms, stock, inbound, sid, (0, worst_day))[-1]
        row = {"supplier": sid, "name": names[sid], "shipmentsOnTheRoad": len({e["label"] for e in mine}),
               "unitsOnTheRoad": sum(e["left"] for e in mine), "lostLinesAtMax": end["lostLines"],
               "lostValueAtMax": end["lostValue"], "firstBreakDays": None}
        if end["lostLines"]:
            row["firstBreakDays"] = _first_break(_curve(stamp, days, lines, boms, stock, inbound, sid, delays))
        overview.append(row)
    overview.sort(key=lambda r: (r["firstBreakDays"] is None, r["firstBreakDays"] or 0, -r["lostValueAtMax"], r["supplier"]))
    curve = _curve(stamp, days, lines, boms, stock, inbound, supplier, delays)
    return 200, {"asOf": lots_mod.fmt(stamp), "policy": {"minShelfDays": days, "horizonDays": horizon_days},
                 "baseline": totals(baseline), "delays": list(delays), "overview": overview,
                 "scope": {"supplier": supplier, "name": names[supplier] if supplier else "All suppliers"},
                 "firstBreakDays": _first_break(curve), "curve": curve}


# ------------------------------------------------------------------------------------------------ shortage

MAX_PARTS = 8
MAX_SOURCES = 4


def _median(values: list[float]) -> float | None:
    ordered = sorted(values)
    if not ordered:
        return None
    mid = len(ordered) // 2
    return float(ordered[mid]) if len(ordered) % 2 else (ordered[mid - 1] + ordered[mid]) / 2


def _percentile(values: list[float], pct: float) -> float | None:
    ordered = sorted(values)
    if not ordered:
        return None
    return float(ordered[min(len(ordered) - 1, int(round(pct * (len(ordered) - 1))))])


def source_history(execute) -> dict[str, dict[str, dict]]:
    """For every part, what each supplier has delivered before: units, shipments, on-time share and lead time.

    Lead time is the days from the purchase order being placed to the goods arriving, as the supplier performed.
    """
    from . import delivery

    names = {r[0]: r[1] for r in _rows(execute, "SELECT uid, name FROM SC_Data.Supplier")}
    facts = {}
    for uid, po, supplier, _n, _t, _c, _m, actual, committed, placed, requested, _v in _rows(execute, delivery.SQL_DELIVERED):
        got = delivery.compute({"delivered": actual, "requested": requested, "committed": committed, "placed": placed})
        facts[uid] = (supplier, got)
    history: dict[str, dict[str, dict]] = defaultdict(dict)
    for ship, part, qty in _rows(execute, "SELECT supplyShipmentId, productId, quantityShipped FROM SC_Data.SupplyShipmentLine"):
        if ship not in facts:
            continue
        supplier, got = facts[ship]
        row = history[part].setdefault(supplier, {"supplier": supplier, "name": names.get(supplier, supplier),
                                                  "shipments": set(), "units": 0.0, "onTime": 0, "leads": []})
        row["units"] += float(qty or 0)
        if ship not in row["shipments"]:
            row["shipments"].add(ship)
            row["onTime"] += 1 if got["on_time"] else 0
            if got["lead_time_days"] is not None:
                row["leads"].append(got["lead_time_days"])
    out: dict[str, dict[str, dict]] = {}
    for part, suppliers in history.items():
        out[part] = {}
        for sid, row in suppliers.items():
            count = len(row["shipments"])
            out[part][sid] = {"supplier": sid, "name": row["name"], "shipments": count,
                              "units": round(row["units"], 2),
                              "onTimePct": round(100.0 * row["onTime"] / count, 1) if count else None,
                              "leadDaysTypical": _median(row["leads"]), "leadDaysSlow": _percentile(row["leads"], 0.9)}
    return out


def rank_sources(candidates: list[dict], now: date, due: list[dict]) -> list[dict]:
    """Adds, for each supplier, how much of the shortage an order placed today could still cover.

    ``due`` lists the blocked lines of one part (ship day, units missing, value). A line is recoverable from a supplier
    when the goods, at that supplier's typical lead time, arrive by the line's ship day. The slow lead time (the 9th
    delivery in 10) is kept as the cautious figure.
    """
    ranked = []
    for c in candidates:
        typical, slow = c["leadDaysTypical"], c["leadDaysSlow"]
        row = {**c, "arrivesTypical": None, "arrivesSlow": None, "recoverLines": 0, "recoverUnits": 0.0,
               "recoverValue": 0.0, "recoverLinesSlow": 0}
        if typical is not None:
            row["arrivesTypical"] = (now + timedelta(days=int(round(typical)))).isoformat()
            row["arrivesSlow"] = (now + timedelta(days=int(round(slow if slow is not None else typical)))).isoformat()
            fast = [d for d in due if d["shipDay"] >= now + timedelta(days=int(round(typical)))]
            cautious = [d for d in due if d["shipDay"] >= now + timedelta(days=int(round(slow if slow is not None else typical)))]
            row.update({"recoverLines": len(fast), "recoverUnits": round(sum(d["short"] for d in fast), 2),
                        "recoverValue": round(sum(d["value"] for d in fast), 2), "recoverLinesSlow": len(cautious)})
        ranked.append(row)
    ranked.sort(key=lambda r: (-r["recoverValue"], -r["recoverLinesSlow"],
                               -(r["onTimePct"] if r["onTimePct"] is not None else -1), r["name"]))
    return ranked


def shortage(execute: Callable[..., Iterable], as_of: str, cfg: dict, min_days: int | None = None,
             horizon_days: int = DEFAULT_HORIZON_DAYS, slip_days: int = 0) -> tuple[int, dict]:
    """The parts that keep order lines from shipping, how much is missing, and who could still deliver in time.

    The plan counts the stock on hand and the shipments on the road, each ``slip_days`` later than promised. A line is
    blocked when any part of its
    basket cannot be found; ``freesAlone`` counts the lines that one part is the only thing missing for, so buying
    that part alone releases them.
    """
    stamp, days, now, lines, boms = _context(execute, as_of, cfg, min_days, horizon_days)
    inbound = inbound_entries(execute, now)
    slip = max(0, min(int(slip_days), 60))
    supply = stock_entries(execute, cfg["warehouse"]) + delayed(inbound, None, slip)
    result = allocate(lines, boms, supply, stamp, days)
    base = totals(result)
    parts: dict[str, dict] = {}
    for r in result:
        if r["covered"]:
            continue
        sole = len(r["blockedBy"]) == 1
        for m in r["blockedBy"]:
            p = parts.setdefault(m["item"], {"item": m["item"], "unitsShort": 0.0, "lines": 0, "value": 0.0, "freesAlone": 0,
                                             "valueFreedAlone": 0.0, "neededBy": r["shipDay"], "due": []})
            p["unitsShort"] += m["short"]
            p["lines"] += 1
            p["value"] += r["value"]
            p["neededBy"] = min(p["neededBy"], r["shipDay"])
            p["due"].append({"shipDay": r["shipDay"], "short": m["short"], "value": r["value"]})
            if sole:
                p["freesAlone"] += 1
                p["valueFreedAlone"] += r["value"]
    history = source_history(execute) if parts else {}
    rows = []
    for part, p in parts.items():
        info = lots_mod.item_info(execute, part) or {}
        sources = rank_sources(list(history.get(part, {}).values()), now, p["due"])
        rows.append({"item": part, "name": info.get("name") or part, "unitsShort": round(p["unitsShort"], 2), "lines": p["lines"],
                     "value": round(p["value"], 2), "freesAlone": p["freesAlone"], "valueFreedAlone": round(p["valueFreedAlone"], 2),
                     "neededBy": p["neededBy"].isoformat(), "daysLeft": (p["neededBy"] - now).days,
                     "latestNeeded": max(d["shipDay"] for d in p["due"]).isoformat(),
                     "sources": sources[:MAX_SOURCES], "sourceCount": len(sources)})
    rows.sort(key=lambda r: (-r["valueFreedAlone"], -r["value"], r["item"]))
    return 200, {"asOf": lots_mod.fmt(stamp), "policy": {"minShelfDays": days, "horizonDays": horizon_days},
                 "slipDays": slip, "plan": base, "blockedLines": base["lines"] - base["coveredLines"],
                 "blockedValue": round(base["value"] - base["coveredValue"], 2), "parts": rows[:MAX_PARTS],
                 "note": "The plan counts stock on hand and the shipments on the road. Lead times come from the deliveries "
                         "each supplier made before; nothing here places an order."}
