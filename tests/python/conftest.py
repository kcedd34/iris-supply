"""A SQLite stand-in for the SC_Data tables, filled with the real dataset through the real loader.

The business queries are written in plain SQL on purpose, so the same statements run here and in IRIS.
"""
import os
import sqlite3
import sys

import pytest

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, "src", "python"))

from rushdesk import loader  # noqa: E402

DATASET = os.path.join(ROOT, "data", "dataset")
EXTENDED = os.path.join(ROOT, "data", "extended")

FACT_COLUMNS = ["ShipmentId", "PurchaseOrderId", "SupplierId", "SupplierName", "SupplierType", "CarrierName",
                "TransportMode", "PlacedDate", "RequestedDate", "CommittedDate", "DeliveredDate", "DaysLate",
                "OnTime", "LateVsCommitment", "LeadTimeDays", "PromisedLeadDays", "OrderValue", "Outcome",
                "RequestedMonth"]


def _columns(spec):
    cols = [c for c in spec.columns.values() if c not in loader.SKIP_COLUMNS] + list(spec.constants)
    if spec.table == "Location":
        cols += ["latitude", "longitude"]
    if spec.table == "SupplyShipment":
        cols += ["purchaseOrder"]
    if spec.table == "ProductInventory":
        cols += ["quantityReserved"]  # exists in the SCO model, empty in the contest files
    return list(dict.fromkeys(cols))


def make_executor(conn):
    def execute(sql, *params):
        cursor = conn.execute(sql, params)
        return cursor.fetchall()
    return execute


@pytest.fixture(scope="session")
def db():
    conn = sqlite3.connect(":memory:")
    conn.execute("ATTACH ':memory:' AS SC_Data")
    conn.execute("ATTACH ':memory:' AS RushDesk_Data")
    for spec in loader.SPECS + loader.EXTENDED_SPECS:
        conn.execute(f"CREATE TABLE SC_Data.{spec.table} ({', '.join(_columns(spec))})")
    extra = {
        "WarehouseHumidity": ["uid", "locationId", "observedAt", "relativeHumidity", "temperatureC", "dewPointC",
                              "isForecast", "readingSource"],
        "Issue": ["uid", "status", "severity", "urgency", "description", "source", "issueData", "triggerType",
                  "impactedObjectType", "impactedObjectId", "issueCategory"],
    }
    for table, cols in extra.items():
        conn.execute(f"CREATE TABLE SC_Data.{table} ({', '.join(cols)})")
    conn.execute(f"CREATE TABLE RushDesk_Data.DeliveryFact ({', '.join(FACT_COLUMNS)})")
    execute = make_executor(conn)
    loader.load_all(DATASET, execute)
    loader.load_all(EXTENDED, execute, None, loader.EXTENDED_SPECS)
    return conn


@pytest.fixture(scope="session")
def execute(db):
    return make_executor(db)
