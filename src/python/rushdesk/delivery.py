"""Supplier delivery performance: compares each delivered supply shipment with the purchase order it fulfils."""
from __future__ import annotations

from datetime import date, datetime
from typing import Callable, Iterable

SQL_DELIVERED = """
SELECT s.uid, s.purchaseOrder, s.supplierId, sup.name, sup.type, car.name, s.transportMode,
       s.actualTimeOfArrival, s.committedTimeOfArrival, po.orderPlacedDate, po.requestedDeliveryDate, po.orderValue
FROM SC_Data.SupplyShipment s
JOIN SC_Data.PurchaseOrder po ON po.uid = s.purchaseOrder
LEFT JOIN SC_Data.Supplier sup ON sup.uid = s.supplierId
LEFT JOIN SC_Data.Carrier car ON car.uid = s.carrierId
WHERE s.actualTimeOfArrival IS NOT NULL
"""

INSERT = (
    "INSERT INTO RushDesk_Data.DeliveryFact (ShipmentId, PurchaseOrderId, SupplierId, SupplierName, SupplierType, "
    "CarrierName, TransportMode, PlacedDate, RequestedDate, CommittedDate, DeliveredDate, DaysLate, OnTime, "
    "LateVsCommitment, LeadTimeDays, PromisedLeadDays, OrderValue, Outcome, RequestedMonth) "
    "VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)"
)


HOROLOG_EPOCH = date(1840, 12, 31)


def horolog(day: date | None) -> int | None:
    """IRIS stores %Date values as days since 1840-12-31; embedded SQL runs in logical mode."""
    return None if day is None else (day - HOROLOG_EPOCH).days


def to_date(value) -> date | None:
    """Reads 'YYYY-MM-DD' or 'YYYY-MM-DD hh:mm:ss' (or a datetime) and keeps the calendar day."""
    if value is None or value == "":
        return None
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    return datetime.strptime(str(value)[:10], "%Y-%m-%d").date()


def compute(row: dict, tolerance_days: int = 0) -> dict:
    """Derives the performance figures of one delivery. ``row`` carries the raw dates of the shipment and its order."""
    delivered = to_date(row["delivered"])
    requested = to_date(row["requested"])
    committed = to_date(row.get("committed"))
    placed = to_date(row.get("placed"))
    days_late = max(0, (delivered - requested).days)
    on_time = 1 if days_late <= tolerance_days else 0
    return {
        "delivered": delivered,
        "requested": requested,
        "committed": committed,
        "placed": placed,
        "days_late": days_late,
        "on_time": on_time,
        "late_vs_commitment": 1 if committed and delivered > committed else 0,
        "lead_time_days": (delivered - placed).days if placed else None,
        "promised_lead_days": (requested - placed).days if placed else None,
        "outcome": "On time" if on_time else "Late",
        "month": requested.strftime("%Y-%m"),
    }


def _delete_all(execute: Callable[..., Iterable], table: str) -> None:
    """IRIS raises SQLCODE 100 when a DELETE finds no rows; for a reset that is not an error."""
    try:
        execute(f"DELETE FROM {table}")
    except Exception as error:  # noqa: BLE001 - the driver exposes the SQLCODE on the exception
        if getattr(error, "sqlcode", None) != 100:
            raise


def rebuild(execute: Callable[..., Iterable], tolerance_days: int = 0) -> int:
    """Recreates the fact table from the SCO data. Returns the number of deliveries written."""
    _delete_all(execute, "RushDesk_Data.DeliveryFact")
    count = 0
    for r in list(execute(SQL_DELIVERED)):
        (shipment, order, supplier, name, kind, carrier, mode, arrived, committed, placed, requested, value) = r
        f = compute({"delivered": arrived, "requested": requested, "committed": committed, "placed": placed},
                    tolerance_days)
        execute(INSERT, shipment, order, supplier, name, kind, carrier, mode,
                horolog(f["placed"]), horolog(f["requested"]), horolog(f["committed"]),
                horolog(f["delivered"]), f["days_late"], f["on_time"], f["late_vs_commitment"], f["lead_time_days"],
                f["promised_lead_days"], float(value) if value is not None else None, f["outcome"], f["month"])
        count += 1
    return count


def supplier_stats(facts: list[dict]) -> dict:
    """Aggregates a supplier's computed deliveries: used by the unit tests and by the evaluation script."""
    n = len(facts)
    if n == 0:
        return {"deliveries": 0, "on_time_pct": None, "avg_days_late": None, "avg_lead_days": None}
    leads = [f["lead_time_days"] for f in facts if f["lead_time_days"] is not None]
    return {
        "deliveries": n,
        "on_time_pct": round(100.0 * sum(f["on_time"] for f in facts) / n, 1),
        "avg_days_late": round(sum(f["days_late"] for f in facts) / n, 2),
        "avg_lead_days": round(sum(leads) / len(leads), 1) if leads else None,
    }
