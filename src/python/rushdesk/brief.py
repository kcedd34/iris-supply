"""What Sam looks at on a Monday morning: suppliers, pack readiness, sales orders, revenue, issues and a ranked to-do list."""
from __future__ import annotations

from collections import defaultdict
from datetime import date, datetime, timedelta
from typing import Callable, Iterable

from . import lots as lots_mod

HOROLOG_EPOCH = date(1840, 12, 31)
OPEN_ORDER = ("open", "partialship")  # compared in lower case: IRIS returns grouped text in upper case


def day_of(value) -> date | None:
    """A calendar day from an IRIS %Date (days since 1840-12-31), a timestamp string or a date."""
    if value is None or value == "":
        return None
    if isinstance(value, date) and not isinstance(value, datetime):
        return value
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, (int, float)):
        return HOROLOG_EPOCH + timedelta(days=int(value))
    text = str(value)
    if text.isdigit():
        return HOROLOG_EPOCH + timedelta(days=int(text))
    return datetime.strptime(text[:10], "%Y-%m-%d").date()


def _rows(execute, sql, *params):
    return list(execute(sql, *params))


def _plural(n: int, one: str, many: str | None = None) -> str:
    return f"{n} {one if n == 1 else (many or one + 's')}"


def _status(on_time_pct: float | None, watch: float, warning: float) -> str:
    if on_time_pct is None:
        return "unknown"
    if on_time_pct < warning:
        return "poor"
    if on_time_pct < watch:
        return "watch"
    return "good"


# ----------------------------------------------------------------------------------------------- suppliers

def suppliers(execute: Callable[..., Iterable], as_of: str, cfg: dict) -> list[dict]:
    now = day_of(as_of)
    recent_from = now - timedelta(days=14)
    stats = {}
    names = {r[0]: (r[1], r[2]) for r in _rows(execute, "SELECT uid, name, type FROM SC_Data.Supplier")}
    for sid, n, ok, days_late, lead, broken in _rows(
            execute,
            "SELECT SupplierId, COUNT(*), SUM(OnTime), AVG(DaysLate), AVG(LeadTimeDays), "
            "SUM(LateVsCommitment) FROM RushDesk_Data.DeliveryFact WHERE DeliveredDate <= ? "
            "GROUP BY SupplierId", (now - HOROLOG_EPOCH).days):
        name, tier = names.get(sid, (sid, ""))
        stats[sid] = {"id": sid, "name": name, "tier": tier, "deliveries": int(n), "onTime": int(ok or 0),
                      "avgDaysLate": round(float(days_late or 0), 2), "avgLeadDays": round(float(lead or 0), 1),
                      "brokenCommitments": int(broken or 0)}
    recent = defaultdict(lambda: [0, 0])
    for sid, delivered, on_time in _rows(execute, "SELECT SupplierId, DeliveredDate, OnTime FROM RushDesk_Data.DeliveryFact"):
        d = day_of(delivered)
        if d and recent_from < d <= now:
            recent[sid][0] += 1
            recent[sid][1] += int(on_time or 0)
    contacts = {r[0]: {"name": r[1], "role": r[2], "phone": r[3], "email": r[4]}
                for r in _rows(execute, "SELECT supplierId, contactName, contactRole, phone, email FROM SC_Data.SupplierContact")}
    in_flight = defaultdict(lambda: {"shipments": 0, "projectedLate": 0, "value": 0.0, "lateValue": 0.0, "worstDays": 0})
    for sid, eta, requested, value in _rows(
            execute,
            "SELECT s.supplierId, s.estimatedTimeOfArrival, po.requestedDeliveryDate, po.orderValue "
            "FROM SC_Data.SupplyShipment s JOIN SC_Data.PurchaseOrder po ON po.uid = s.purchaseOrder "
            "WHERE s.actualTimeOfArrival IS NULL"):
        row = in_flight[sid]
        row["shipments"] += 1
        row["value"] += float(value or 0)
        expected = max(day_of(eta), now) if eta else now
        late_by = (expected - day_of(requested)).days if requested else 0
        if late_by > 0:
            row["projectedLate"] += 1
            row["lateValue"] += float(value or 0)
            row["worstDays"] = max(row["worstDays"], late_by)
    waiting = defaultdict(lambda: {"orders": 0, "value": 0.0, "nextShipBy": None})
    for sid, ship_by, value in _rows(
            execute,
            "SELECT po.supplierId, po.requestedShipDate, po.orderValue FROM SC_Data.PurchaseOrder po "
            "WHERE po.orderStatus = 'Open' AND NOT EXISTS (SELECT 1 FROM SC_Data.SupplyShipment s WHERE s.purchaseOrder = po.uid)"):
        row = waiting[sid]
        row["orders"] += 1
        row["value"] += float(value or 0)
        d = day_of(ship_by)
        if d and (row["nextShipBy"] is None or d < row["nextShipBy"]):
            row["nextShipBy"] = d
    result = []
    for sid in sorted(set(stats) | set(names)):
        s = stats.get(sid) or {"id": sid, "name": names.get(sid, (sid, ""))[0], "tier": names.get(sid, ("", ""))[1],
                               "deliveries": 0, "onTime": 0, "avgDaysLate": 0.0, "avgLeadDays": 0.0,
                               "brokenCommitments": 0}
        pct = round(100.0 * s["onTime"] / s["deliveries"], 1) if s["deliveries"] else None
        r_n, r_ok = recent[sid]
        recent_pct = round(100.0 * r_ok / r_n, 1) if r_n else None
        flight = in_flight[sid]
        queue = waiting[sid]
        s.update({
            "onTimePct": pct, "late": s["deliveries"] - s["onTime"],
            "status": _status(pct, cfg["onTimeWatch"], cfg["onTimeWarning"]),
            "recentDeliveries": r_n, "recentOnTimePct": recent_pct,
            "trend": None if pct is None or recent_pct is None else round(recent_pct - pct, 1),
            "inTransit": {"shipments": flight["shipments"], "projectedLate": flight["projectedLate"],
                          "value": round(flight["value"], 2), "lateValue": round(flight["lateValue"], 2),
                          "worstDays": flight["worstDays"]},
            "notShipped": {"orders": queue["orders"], "value": round(queue["value"], 2),
                           "nextShipBy": queue["nextShipBy"].isoformat() if queue["nextShipBy"] else None},
            "contact": contacts.get(sid),
        })
        result.append(s)
    result.sort(key=lambda r: (r["onTimePct"] is None, r["onTimePct"] if r["onTimePct"] is not None else 101))
    return result


def supplier_detail(execute: Callable[..., Iterable], supplier: str, as_of: str, cfg: dict) -> dict | None:
    match = [s for s in suppliers(execute, as_of, cfg) if s["id"] == supplier]
    if not match:
        return None
    now = (day_of(as_of) - HOROLOG_EPOCH).days
    late = []
    for ship, order, requested, delivered, days_late, value, committed in _rows(
            execute,
            "SELECT ShipmentId, PurchaseOrderId, RequestedDate, DeliveredDate, DaysLate, OrderValue, LateVsCommitment "
            "FROM RushDesk_Data.DeliveryFact WHERE SupplierId = ? AND OnTime = 0 AND DeliveredDate <= ? "
            "ORDER BY DeliveredDate DESC, ShipmentId LIMIT 25", supplier, now):
        late.append({"shipmentId": ship, "purchaseOrderId": order, "requested": day_of(requested).isoformat(),
                     "delivered": day_of(delivered).isoformat(), "daysLate": int(days_late),
                     "orderValue": float(value or 0), "missedCommitment": bool(committed)})
    weekly = defaultdict(lambda: [0, 0])
    for requested, on_time in _rows(execute, "SELECT RequestedDate, OnTime FROM RushDesk_Data.DeliveryFact "
                                              "WHERE SupplierId = ? AND DeliveredDate <= ?", supplier, now):
        d = day_of(requested)
        monday = d - timedelta(days=d.weekday())
        weekly[monday][0] += 1
        weekly[monday][1] += int(on_time or 0)
    series = [{"weekOf": k.isoformat(), "deliveries": v[0], "onTimePct": round(100.0 * v[1] / v[0], 1)}
              for k, v in sorted(weekly.items())]
    product_names = {r[0]: r[1] for r in _rows(execute, "SELECT uid, name FROM SC_Data.Product")}
    parts = [{"item": r[0], "name": product_names.get(r[0], r[0]), "lines": int(r[1])} for r in _rows(
        execute,
        "SELECT pol.productId, COUNT(*) FROM SC_Data.PurchaseOrderLine pol "
        "JOIN SC_Data.PurchaseOrder po ON po.uid = pol.purchaseOrderId "
        "WHERE po.supplierId = ? GROUP BY pol.productId ORDER BY COUNT(*) DESC", supplier)]
    return {**match[0], "latestLate": late, "weekly": series, "supplies": parts}


# ------------------------------------------------------------------------------------------ pack readiness

def _primary_suppliers(execute) -> dict[str, str]:
    counts = defaultdict(lambda: defaultdict(int))
    for part, supplier, n in _rows(
            execute,
            "SELECT pol.productId, po.supplierId, COUNT(*) FROM SC_Data.PurchaseOrderLine pol "
            "JOIN SC_Data.PurchaseOrder po ON po.uid = pol.purchaseOrderId GROUP BY pol.productId, po.supplierId"):
        counts[part][supplier] += int(n)
    return {part: max(by.items(), key=lambda kv: kv[1])[0] for part, by in counts.items()}


def pack_readiness(execute: Callable[..., Iterable], as_of: str, cfg: dict, horizon_days: int = 14) -> dict:
    now = day_of(as_of)
    stamp = lots_mod.parse_ts(as_of if len(as_of) > 10 else as_of + " 00:00:00")
    limit = now + timedelta(days=horizon_days)
    products = {r[0]: {"name": r[1], "family": r[2]} for r in _rows(execute, "SELECT uid, name, productFamily FROM SC_Data.Product")}
    boms = defaultdict(list)
    for basket, part, qty in _rows(execute, "SELECT productId, itemId, quantity FROM SC_Data.BOM "
                                            "WHERE isAlternate IS NULL OR isAlternate = 0"):
        boms[basket].append((part, float(qty)))
    shipped = defaultdict(float)
    # Grouped text comes back in upper case from IRIS, so keys are compared in lower case.
    for line, qty in _rows(execute, "SELECT salesOrderLineId, SUM(quantityShipped) FROM SC_Data.SalesShipmentLine GROUP BY salesOrderLineId"):
        shipped[line.lower()] = float(qty or 0)
    demand = defaultdict(lambda: {"overdue": 0.0, "next": 0.0, "later": 0.0})
    price = defaultdict(lambda: [0.0, 0.0])
    for uid, basket, qty, value, ship_by, status in _rows(
            execute,
            "SELECT sol.uid, sol.productId, sol.quantity, sol.value, so.requestedShipDate, so.orderStatus "
            "FROM SC_Data.SalesOrderLine sol JOIN SC_Data.SalesOrder so ON so.uid = sol.salesOrderId"):
        q = float(qty or 0)
        price[basket][0] += float(value or 0)
        price[basket][1] += q
        if status.lower() not in OPEN_ORDER:
            continue
        remaining = max(0.0, q - shipped.get(uid.lower(), 0.0))
        d = day_of(ship_by)
        bucket = "overdue" if d and d < now else "next" if d and d <= limit else "later"
        demand[basket][bucket] += remaining
    stock = defaultdict(float)
    soonest = {}
    for lot in lots_mod.load_lots(execute, cfg["warehouse"]):
        if lot["expires"] is not None and lot["expires"] <= stamp:
            continue
        stock[lot["productId"]] += lot["available"]
        if lot["expires"] is not None:
            soonest[lot["productId"]] = min(soonest.get(lot["productId"], lot["expires"]), lot["expires"])
    inbound = defaultdict(lambda: {"quantity": 0.0, "byHorizon": 0.0, "next": None, "nextSupplier": None, "projectedLate": 0.0})
    for part, qty, eta, requested, supplier in _rows(
            execute,
            "SELECT ssl.productId, ssl.quantityShipped, s.estimatedTimeOfArrival, po.requestedDeliveryDate, s.supplierId "
            "FROM SC_Data.SupplyShipmentLine ssl JOIN SC_Data.SupplyShipment s ON s.uid = ssl.supplyShipmentId "
            "JOIN SC_Data.PurchaseOrder po ON po.uid = s.purchaseOrder WHERE s.actualTimeOfArrival IS NULL"):
        arrive = day_of(eta)
        arrive = max(arrive, now) if arrive else arrive
        row = inbound[part]
        row["quantity"] += float(qty or 0)
        if arrive and arrive <= limit:
            row["byHorizon"] += float(qty or 0)
        if arrive and (row["next"] is None or arrive < row["next"]):
            row["next"] = arrive
            row["nextSupplier"] = supplier
        if arrive and requested and arrive > day_of(requested):
            row["projectedLate"] += float(qty or 0)
    supplier_of = _primary_suppliers(execute)
    part_demand = defaultdict(float)
    for basket, buckets in demand.items():
        for part, per in boms.get(basket, []):
            part_demand[part] += (buckets["overdue"] + buckets["next"]) * per
    parts = []
    for part in sorted(part_demand):
        need = part_demand[part]
        have = stock.get(part, 0.0)
        coming = inbound[part]["byHorizon"]
        short = max(0.0, need - have - coming)
        state = "ok" if have >= need else "inbound-dependent" if have + coming >= need else "short"
        parts.append({"item": part, "name": products.get(part, {}).get("name", part), "onHand": have,
                      "demand": need, "inbound": coming, "inboundTotal": inbound[part]["quantity"],
                      "state": state, "coverNowPct": round(min(100.0, 100.0 * have / need), 1) if need else 100.0,
                      "nextSupplier": inbound[part]["nextSupplier"],
                      "nextArrival": inbound[part]["next"].isoformat() if inbound[part]["next"] else None,
                      "shortBy": short, "coverPct": round(min(100.0, 100.0 * (have + coming) / need), 1) if need else 100.0,
                      "supplier": supplier_of.get(part), "family": products.get(part, {}).get("family"),
                      "nextExpiry": soonest[part].strftime("%Y-%m-%d") if part in soonest else None})
    parts.sort(key=lambda p: (-p["shortBy"], p["coverNowPct"], p["item"]))
    part_index = {p["item"]: p for p in parts}
    baskets = []
    for basket, buckets in sorted(demand.items()):
        needs = buckets["overdue"] + buckets["next"]
        components = boms.get(basket, [])
        can_now, limiting = None, None
        for part, per in components:
            can = int(stock.get(part, 0.0) // per) if per else 0
            if can_now is None or can < can_now:
                can_now, limiting = can, part
        can_now = can_now or 0
        revenue, units = price[basket]
        unit_price = revenue / units if units else 0.0
        short = max(0.0, needs - can_now)
        baskets.append({
            "item": basket, "name": products.get(basket, {}).get("name", basket), "overdue": buckets["overdue"],
            "next": buckets["next"], "later": buckets["later"], "canBuildNow": can_now, "shortBaskets": short,
            "limitingPart": limiting, "limitingName": products.get(limiting, {}).get("name") if limiting else None,
            "limitingShortBy": part_index.get(limiting, {}).get("shortBy", 0.0) if limiting else 0.0,
            "unitPrice": round(unit_price, 2), "revenueAtRisk": round(short * unit_price, 2),
            "ready": short == 0})
    baskets.sort(key=lambda b: (-b["revenueAtRisk"], b["item"]))
    return {"horizonDays": horizon_days, "baskets": baskets, "parts": parts,
            "revenueAtRisk": round(sum(b["revenueAtRisk"] for b in baskets), 2)}


# ------------------------------------------------------------------------------------------------- sales

def sales(execute: Callable[..., Iterable], as_of: str) -> dict:
    now = day_of(as_of)
    delivered_at = {}
    for order, last in _rows(
            execute,
            "SELECT ssl.salesOrderId, MAX(s.actualTimeOfArrival) FROM SC_Data.SalesShipmentLine ssl "
            "JOIN SC_Data.SalesShipment s ON s.uid = ssl.salesShipmentId WHERE s.actualTimeOfArrival IS NOT NULL "
            "GROUP BY ssl.salesOrderId"):
        delivered_at[order.lower()] = day_of(last)
    customers = {r[0]: r[1] for r in _rows(execute, "SELECT uid, name FROM SC_Data.Customer")}
    counts = {"open": 0, "promisedLate": 0, "lateOverWeek": 0, "overdue": 0, "deliveredLate": 0, "deliveredLateRecent": 0,
              "delivered": 0, "openValue": 0.0, "promisedLateValue": 0.0}
    late_orders = []
    for uid, customer, status, requested, committed, value in _rows(
            execute,
            "SELECT uid, customerId, orderStatus, requestedDeliveryDate, committedDeliveryDate, orderValue "
            "FROM SC_Data.SalesOrder"):
        req, com = day_of(requested), day_of(committed)
        val = float(value or 0)
        state = status.lower()
        if state in OPEN_ORDER or state == "fullship":
            if state in OPEN_ORDER:
                counts["open"] += 1
                counts["openValue"] += val
            overdue = req is not None and req < now
            promised = req is not None and com is not None and com > req
            if overdue:
                counts["overdue"] += 1
            if promised or overdue:
                counts["promisedLate"] += 1
                if ((com - req).days if promised else (now - req).days) >= 7:
                    counts["lateOverWeek"] += 1
                counts["promisedLateValue"] += val
                late_orders.append({"order": uid, "customer": customers.get(customer, customer), "status": status, "requested": req.isoformat() if req else None,
                                    "committed": com.isoformat() if com else None,
                                    "daysLate": (com - req).days if promised else (now - req).days, "value": val,
                                    "reason": "overdue" if overdue else "committed after requested date"})
        arrived = delivered_at.get(uid.lower())
        if arrived and req:
            counts["delivered"] += 1
            if arrived > req:
                counts["deliveredLate"] += 1
                if arrived > now - timedelta(days=14):
                    counts["deliveredLateRecent"] += 1
    late_orders.sort(key=lambda o: (-o["daysLate"], -o["value"], o["order"]))
    delivered = counts["delivered"]
    return {**counts, "deliveredLatePct": round(100.0 * counts["deliveredLate"] / delivered, 1) if delivered else None,
            "lateOrders": late_orders[:50], "lateOrderCount": len(late_orders),
            "openValue": round(counts["openValue"], 2), "promisedLateValue": round(counts["promisedLateValue"], 2)}


def revenue_by_product(execute: Callable[..., Iterable]) -> list[dict]:
    info = {r[0]: (r[1], r[2]) for r in _rows(execute, "SELECT uid, name, productFamily FROM SC_Data.Product")}
    rows = _rows(
        execute,
        "SELECT sol.productId, so.orderStatus, SUM(sol.value), SUM(sol.quantity) "
        "FROM SC_Data.SalesOrderLine sol JOIN SC_Data.SalesOrder so ON so.uid = sol.salesOrderId "
        "GROUP BY sol.productId, so.orderStatus")
    out = {}
    for product, status, value, qty in rows:
        name, family = info.get(product, (product, None))
        row = out.setdefault(product, {"item": product, "name": name, "family": family, "revenue": 0.0,
                                       "openRevenue": 0.0, "units": 0.0})
        row["revenue"] += float(value or 0)
        row["units"] += float(qty or 0)
        if status.lower() in OPEN_ORDER:
            row["openRevenue"] += float(value or 0)
    result = sorted(out.values(), key=lambda r: -r["revenue"])
    for r in result:
        r["revenue"], r["openRevenue"] = round(r["revenue"], 2), round(r["openRevenue"], 2)
    return result


# ------------------------------------------------------------------------------------------------ issues

def issues(execute: Callable[..., Iterable], limit: int = 30) -> dict:
    rows = _rows(execute, "SELECT uid, description, severity, urgency, status, issueCategory, source, issueData "
                          "FROM SC_Data.Issue ORDER BY severity, urgency, uid")
    items = [{"uid": r[0], "description": r[1], "severity": int(r[2] or 0), "urgency": int(r[3] or 0), "status": r[4],
              "category": r[5], "source": r[6], "data": r[7]} for r in rows]
    open_items = [i for i in items if i["status"] != "closed"]
    band = lambda n: "High" if n <= 2 else "Medium" if n == 3 else "Low"
    summary = {"High": 0, "Medium": 0, "Low": 0}
    for i in open_items:
        summary[band(i["severity"])] += 1
    return {"open": len(open_items), "closed": len(items) - len(open_items), "bySeverity": summary,
            "items": open_items[:limit]}


# ------------------------------------------------------------------------------------------------ actions

def unit_costs(execute: Callable[..., Iterable]) -> dict[str, float]:
    """The average purchase price per unit of each part, used to put a dollar figure on stock at risk."""
    return {part: float(value or 0) / float(qty) for part, value, qty in _rows(
        execute, "SELECT productId, SUM(value), SUM(quantity) FROM SC_Data.PurchaseOrderLine GROUP BY productId")
        if qty}


def issue_states(execute: Callable[..., Iterable]) -> dict[str, str]:
    """uid -> status of every issue, so an action knows whether it is already tracked or done."""
    return {r[0]: (r[1] or "open") for r in _rows(execute, "SELECT uid, status FROM SC_Data.Issue")}



def actions(supplier_rows: list[dict], readiness: dict, expiring: dict, humidity: list[dict], sales_info: dict,
            costs: dict | None = None, states: dict | None = None, today: str | None = None) -> list[dict]:
    """The to-do list, biggest money at stake first. Each entry says who to call or what to move, and why now."""
    costs, states = costs or {}, states or {}
    todo = []
    for s in supplier_rows:
        if s["status"] == "poor" or (s["status"] == "watch" and s["inTransit"]["projectedLate"]):
            flight = s["inTransit"]
            todo.append({
                "id": f"call-{s['id']}", "kind": "call-supplier", "priority": 1 if s["status"] == "poor" else 2,
                "title": f"Call {s['name']}",
                "detail": f"{s['onTimePct']:.0f}% on time over {s['deliveries']} deliveries. "
                          f"{_plural(flight['shipments'], 'shipment')} on the road, {flight['projectedLate']} projected late"
                          + (f" (up to {_plural(flight['worstDays'], 'day')})." if flight["worstDays"] else ".")
                          + f" {_plural(s['notShipped']['orders'], 'order')} not shipped yet.",
                "who": s["contact"], "route": f"/suppliers/{s['id']}",
                "decideBy": ((f"Overdue since {s['notShipped']['nextShipBy']}, an order should already have shipped"
                              if today and s["notShipped"]["nextShipBy"] < today
                              else f"Before {s['notShipped']['nextShipBy']}, the next order that must ship") if s["notShipped"]["nextShipBy"]
                             else "Today, while the shipments are still on the road"),
                "valueAtRisk": flight["lateValue"], "valueBasis": "Purchase orders on the road that are projected late"})
    by_id = {s["id"]: s for s in supplier_rows}
    parts = {p["item"]: p for p in readiness["parts"]}
    for b in readiness["baskets"]:
        if b["shortBaskets"] <= 0:
            continue
        part = parts.get(b["limitingPart"], {})
        source = by_id.get(part.get("nextSupplier"))
        arrival = part.get("nextArrival")
        waiting = (f" Next delivery {arrival}" + (f" from {source['name']} ({source['onTimePct']:.0f}% on time)."
                                                   if source and source["onTimePct"] is not None else ".")
                   if arrival else " Nothing is on the road for it.")
        todo.append({
            "id": f"short-{b['item']}", "kind": "short-basket",
            "priority": 1 if not arrival or (source and source["status"] == "poor") else 2,
            "title": f"{b['name']}: {b['shortBaskets']:.0f} baskets cannot be packed from stock",
            "detail": f"{b['limitingName']} is the limit: {part.get('onHand', 0):.0f} on hand against "
                      f"{part.get('demand', 0):.0f} needed in {readiness['horizonDays']} days. "
                      f"${b['revenueAtRisk']:,.0f} of orders depend on it." + waiting,
            "who": source["contact"] if source else None, "route": f"/lots?item={b['limitingPart']}",
            "decideBy": f"Before {arrival}, when the next delivery lands" if arrival else "Today, nothing is on the road for it",
            "valueAtRisk": b["revenueAtRisk"], "valueBasis": "Store orders that depend on the missing part"})
    spells = [x for x in humidity if x["state"] == "active"][:1]
    upcoming = [x for x in humidity if x["state"] == "upcoming"]
    if upcoming:
        spells.append(max(upcoming, key=lambda x: (x["peak"], x["hours"])))
    for spell in spells:
        todo.append({
            "id": f"humidity-{spell['uid']}", "kind": "humidity", "priority": 1 if spell["severity"] == 1 else 2,
            "title": ("Damp air now" if spell["state"] == "active" else f"Damp air in {spell['startsInHours']} h")
                     + f": {spell['peak']:.0f}% peak for {spell['hours']} h",
            "detail": spell["recommendation"], "who": None, "route": "/humidity", "issueUid": spell["uid"],
            "decideBy": ("Now, the damp air is already here" if spell["state"] == "active"
                         else f"Within {_plural(max(int(spell['startsInHours']) - 1, 0), 'hour')}, before the damp air arrives"),
            "valueAtRisk": round(sum(l["quantity"] * costs.get(l["productId"], 0.0) for l in spell["lots"] if l["label"] == "High"), 2),
            "valueBasis": "Purchase cost of the lots at high risk in this spell"})
    if expiring["expiredUnits"] > 0:
        todo.append({
            "id": "expired", "kind": "expired-stock", "priority": 2,
            "title": f"{expiring['expiredUnits']:.0f} units are already expired",
            "detail": "Pull them from the racks so they are not packed, and write them off.",
            "who": None, "route": "/lots", "decideBy": "Today, before they are packed",
            "valueAtRisk": round(sum(r["expired"] * costs.get(r["item"], 0.0) for r in expiring["items"]), 2),
            "valueBasis": "Purchase cost of the expired units"})
    if sales_info["promisedLate"]:
        todo.append({
            "id": "late-orders", "kind": "late-orders", "priority": 3,
            "title": f"{sales_info['promisedLate']} store orders are promised after the requested date",
            "detail": f"${sales_info['promisedLateValue']:,.0f} of orders, {sales_info['lateOverWeek']} of them a week or more late. Start with the oldest.",
            "who": None, "route": "/orders", "decideBy": "Today, the oldest ones first",
            "valueAtRisk": sales_info["promisedLateValue"], "valueBasis": "Store orders promised after the requested date"})
    for t in todo:
        t["issueUid"] = t.get("issueUid") or "RD-" + t["id"].upper()[:60]
        t["issueStatus"] = states.get(t["issueUid"])
        t["valueAtRisk"] = round(t.get("valueAtRisk") or 0.0, 2)
    # Done items sink; the rest go by dollars at stake, then urgency.
    todo.sort(key=lambda t: (t["issueStatus"] == "closed", -t["valueAtRisk"], t["priority"], t["id"]))
    return todo


def build(execute: Callable[..., Iterable], as_of: str, cfg: dict, humidity: list[dict]) -> dict:
    sup = suppliers(execute, as_of, cfg)
    ready = pack_readiness(execute, as_of, cfg)
    exp = lots_mod.expiring(execute, as_of, cfg["minShelfDays"], cfg["warehouse"])
    sale = sales(execute, as_of)
    rev = revenue_by_product(execute)
    iss = issues(execute)
    return {
        "asOf": as_of, "suppliers": sup, "readiness": ready, "expiring": exp, "sales": sale, "revenue": rev,
        "issues": iss, "humidity": humidity,
        "actions": actions(sup, ready, exp, humidity, sale, unit_costs(execute), issue_states(execute), str(as_of)[:10]),
        "totals": {"revenue": round(sum(r["revenue"] for r in rev), 2),
                   "openRevenue": round(sum(r["openRevenue"] for r in rev), 2)},
    }
