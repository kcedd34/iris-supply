"""Loads the CrunchCo CSV files into the Supply Chain Orchestrator data model.

The contest files use their own headers (``SupplierId``, ``DeliveryDate``...), which differ from
the SC_Data column names. Each file is mapped here explicitly, one column at a time, so nothing is
guessed. The module has no dependency on IRIS: rows are written through an ``execute`` callable,
which is ``iris.sql.exec`` inside IRIS and a recording stub in the unit tests.
"""
from __future__ import annotations

import csv
import os
from dataclasses import dataclass, field
from typing import Callable, Iterable

SCHEMA = "SC_Data"


@dataclass(frozen=True)
class TableSpec:
    """How one CSV maps onto one SC_Data table."""

    file: str
    table: str
    columns: dict[str, str]  # csv header -> table column
    constants: dict[str, str] = field(default_factory=dict)  # table column -> fixed value
    kinds: dict[str, str] = field(default_factory=dict)  # table column -> "ts" | "num" | "bit"


def _ts(*cols: str) -> dict[str, str]:
    return {c: "ts" for c in cols}


# Load order follows the foreign keys of the data model: parents before children.
SPECS: list[TableSpec] = [
    TableSpec("locations.csv", "Location",
              {"ID": "uid", "Name": "name", "Type": "type", "Status": "status", "Street": "street",
               "City": "city", "State": "stateProvince", "Country": "country", "Zip": "postalCode",
               "Coordinates": "coordinates"}),
    TableSpec("suppliers.csv", "Supplier",
              {"ID": "uid", "Name": "name", "Type": "type", "Status": "status",
               "PrimaryLocation": "primaryLocationId"}),
    TableSpec("customers.csv", "Customer",
              {"ID": "uid", "Name": "name", "Type": "type", "Status": "status",
               "PrimaryLocation": "primaryLocationId"}),
    TableSpec("carriers.csv", "Carrier",
              {"ID": "uid", "Name": "name", "Type": "type", "Status": "status"}),
    TableSpec("products.csv", "Product",
              {"ID": "uid", "Name": "name", "Type": "type", "Brand": "productBrand",
               "Category": "productCategory", "Family": "productFamily"},
              constants={"status": "Active"}),
    TableSpec("BOM.csv", "BOM",
              {"bomid": "uid", "ProductId": "productId", "ItemId": "itemId",
               "Parent Item Id": "parentItemId", "Quantity": "quantity",
               "Unit of Measure": "unitOfMeasure", "Is Alternate": "isAlternate",
               "SubstituteFor": "substituteFor"},
              kinds={"quantity": "num", "isAlternate": "bit"}),
    TableSpec("inventoryThresholds.csv", "InventoryThreshold",
              {"id": "uid", "LocationId": "siteLocationId", "ProductId": "productId",
               "UpperThreshold": "quantityUpperThreshold", "LowerThreshold": "quantityLowerThreshold"},
              kinds={"quantityUpperThreshold": "num", "quantityLowerThreshold": "num"}),
    TableSpec("productInventory.csv", "ProductInventory",
              {"id": "uid", "LocationId": "siteLocationId", "ProductId": "productId",
               "Quantity": "quantity", "UoM": "quantityUom", "ExpirationDate": "expirationDate"},
              constants={"status": "Available"},
              kinds={"quantity": "num", **_ts("expirationDate")}),
    TableSpec("demandPlan.csv", "DemandPlan",
              {"ID": "uid", "Product": "productId", "Location": "locationId", "StartDate": "startDate",
               "PeriodLength": "timeFrameDays", "Quantity": "quantity", "QuantityUOM": "quantityUom"},
              kinds={"quantity": "num", "timeFrameDays": "num", **_ts("startDate")}),
    TableSpec("purchaseOrders.csv", "PurchaseOrder",
              {"ID": "uid", "SupplierId": "supplierId", "Status": "orderStatus",
               "PlacedDate": "orderPlacedDate", "ShipTo": "shipToLocationId", "OrderValue": "orderValue",
               "ValueCurrency": "orderCurrency", "RequestShipDate": "requestedShipDate",
               "RequestedDeliveryDate": "requestedDeliveryDate"},
              kinds={"orderValue": "num", **_ts("orderPlacedDate", "requestedShipDate", "requestedDeliveryDate")}),
    TableSpec("purchaseOrderLines.csv", "PurchaseOrderLine",
              {"ID": "uid", "OrderId": "purchaseOrderId", "lineNumber": "lineNumber",
               "ProductId": "productId", "Quantity": "quantity", "UoM": "unitOfMeasure",
               "Status": "status", "Value": "value", "Currency": "valueCurrency"},
              kinds={"quantity": "num", "value": "num"}),
    TableSpec("supplyShipments.csv", "SupplyShipment",
              {"ID": "uid", "SupplierId": "supplierId", "Status": "status", "CarrierID": "carrierId",
               "OriginId": "originLocationId", "DestinationId": "destinationLocationId",
               "ShipDate": "actualShipDate", "ETA": "estimatedTimeOfArrival",
               "DeliveryDate": "actualTimeOfArrival",
               "RequestedDeliveryDate": "requestedTimeOfArrival",
               "CommittedDeliveryDate": "committedTimeOfArrival", "TransportMode": "transportMode",
               "LatestCoordinate": "latestCoordinate"},
              kinds=_ts("actualShipDate", "estimatedTimeOfArrival", "actualTimeOfArrival",
                        "requestedTimeOfArrival", "committedTimeOfArrival")),
    TableSpec("supplyShipmentLines.csv", "SupplyShipmentLine",
              {"ID": "uid", "ShipmentId": "supplyShipmentId", "lineNumber": "lineNumber",
               "OrderLineId": "purchaseOrderLineId", "OrderId": "purchaseOrderId",
               "OrderLineNumber": "purchaseOrderLineNumber", "ProductId": "productId",
               "Quantity": "quantityShipped", "UoM": "unitOfMeasure"},
              kinds={"quantityShipped": "num"}),
    TableSpec("salesOrders.csv", "SalesOrder",
              {"ID": "uid", "CustomerId": "customerId", "Status": "orderStatus", "Type": "type_",
               "PlacedDate": "orderPlacedDate", "ShipTo": "shipToLocationId", "OrderValue": "orderValue",
               "ValueCurrency": "orderCurrency", "RequestShipDate": "requestedShipDate",
               "RequestedDeliveryDate": "requestedDeliveryDate", "CommittedShipDate": "committedShipDate",
               "CommittedDeliveryDate": "committedDeliveryDate"},
              kinds={"orderValue": "num", **_ts("orderPlacedDate", "requestedShipDate", "requestedDeliveryDate",
                                              "committedShipDate", "committedDeliveryDate")}),
    TableSpec("salesOrderLines.csv", "SalesOrderLine",
              {"ID": "uid", "OrderId": "salesOrderId", "lineNumber": "lineNumber", "ProductId": "productId",
               "Quantity": "quantity", "UoM": "unitOfMeasure", "Status": "status", "Value": "value",
               "Currency": "valueCurrency"},
              kinds={"quantity": "num", "value": "num"}),
    TableSpec("salesShipments.csv", "SalesShipment",
              {"ID": "uid", "CustomerId": "customerId", "Status": "status", "CarrierID": "carrierId",
               "OriginId": "originLocationId", "DestinationId": "destinationLocationId",
               "ShipDate": "actualShipDate", "ETA": "estimatedTimeOfArrival",
               "DeliveryDate": "actualTimeOfArrival", "RequestedDeliveryDate": "requestedTimeOfArrival",
               "CommittedDeliveryDate": "committedTimeOfArrival", "TransportMode": "transportMode",
               "LatestCoordinate": "latestCoordinate"},
              kinds=_ts("actualShipDate", "estimatedTimeOfArrival", "actualTimeOfArrival",
                        "requestedTimeOfArrival", "committedTimeOfArrival")),
    TableSpec("salesShipmentLines.csv", "SalesShipmentLine",
              {"ID": "uid", "ShipmentId": "salesShipmentId", "lineNumber": "lineNumber",
               "OrderLineId": "salesOrderLineId", "OrderId": "salesOrderId",
               "OrderLineNumber": "salesOrderLineNumber", "ProductId": "productId",
               "Quantity": "quantityShipped", "UoM": "unitOfMeasure"},
              kinds={"quantityShipped": "num"}),
]

# Objects that RushDesk adds to the data model (see RushDesk.Install.Model). Loaded from data/extended.
EXTENDED_SPECS: list[TableSpec] = [
    TableSpec("warehouseZones.csv", "WarehouseZone",
              {"ID": "uid", "Name": "name", "Exposure": "exposure", "Note": "note"},
              kinds={"exposure": "num"}),
    TableSpec("lotPlacements.csv", "LotPlacement",
              {"ID": "uid", "InventoryId": "inventoryId", "ZoneId": "zoneId", "Bay": "bay"}),
    TableSpec("supplierContacts.csv", "SupplierContact",
              {"ID": "uid", "SupplierId": "supplierId", "ContactName": "contactName", "Role": "contactRole",
               "Phone": "phone", "Email": "email"}),
    TableSpec("humiditySensitivity.csv", "HumiditySensitivity",
              {"Family": "uid", "Sensitivity": "sensitivity", "Effect": "effect"},
              kinds={"sensitivity": "num"}),
]

# A column the model does not accept under the spelled name is dropped here instead of failing the load.
SKIP_COLUMNS = {"type_"}


def coerce(value: str, kind: str | None):
    """Turns a CSV cell into the value the SQL column expects. Empty cells become NULL."""
    if value is None:
        return None
    value = value.strip()
    if value == "":
        return None
    if kind == "ts":
        return value if len(value) > 10 else f"{value} 00:00:00"
    if kind == "num":
        return float(value)
    if kind == "bit":
        return 1 if value.lower() in ("1", "yes", "true", "y") else 0
    return value


def split_coordinates(value: str | None) -> tuple[str | None, str | None]:
    """'40.26, -76.79' -> ('40.26', '-76.79')."""
    if not value or "," not in value:
        return None, None
    lat, lon = (p.strip() for p in value.split(",", 1))
    return lat or None, lon or None


def read_rows(path: str) -> list[dict[str, str]]:
    with open(path, newline="", encoding="utf-8") as handle:
        return list(csv.DictReader(handle))


def build_insert(spec: TableSpec, columns: list[str]) -> str:
    names = ", ".join(columns)
    marks = ", ".join("?" for _ in columns)
    return f"INSERT INTO {SCHEMA}.{spec.table} ({names}) VALUES ({marks})"


def table_rows(spec: TableSpec, rows: Iterable[dict[str, str]], order_of: dict[str, str] | None = None):
    """Yields (columns, values) per CSV row, with constants and bookkeeping columns added."""
    for raw in rows:
        data: dict[str, object] = {}
        for header, column in spec.columns.items():
            if column in SKIP_COLUMNS:
                continue
            data[column] = coerce(raw.get(header, ""), spec.kinds.get(column))
        for column, value in spec.constants.items():
            data[column] = value
        if spec.table == "Location":
            data["latitude"], data["longitude"] = split_coordinates(data.get("coordinates"))  # type: ignore[arg-type]
        if spec.table == "SupplyShipment" and order_of is not None:
            data["purchaseOrder"] = order_of.get(raw["ID"])
        # An empty cell is left out of the INSERT: a literal NULL fails validation on the date columns.
        columns = [c for c, v in data.items() if v is not None]
        yield columns, [data[c] for c in columns]


def load_all(directory: str, execute: Callable[..., object], only: set[str] | None = None,
             specs: list[TableSpec] | None = None) -> dict[str, int]:
    """Inserts every file of ``directory``. Returns rows loaded per table. A table that already holds rows is left alone."""
    counts: dict[str, int] = {}
    specs = SPECS if specs is None else specs
    shipment_order: dict[str, str] = {}
    lines_path = os.path.join(directory, "supplyShipmentLines.csv")
    if os.path.exists(lines_path):
        for line in read_rows(lines_path):
            shipment_order.setdefault(line["ShipmentId"], line["OrderId"])
    for spec in specs:
        if only and spec.table not in only:
            continue
        path = os.path.join(directory, spec.file)
        if not os.path.exists(path):
            continue
        existing = execute(f"SELECT COUNT(*) FROM {SCHEMA}.{spec.table}")
        if _first_value(existing) > 0:
            counts[spec.table] = 0
            continue
        total = 0
        for columns, values in table_rows(spec, read_rows(path), shipment_order):
            execute(build_insert(spec, columns), *values)
            total += 1
        counts[spec.table] = total
    return counts


def _first_value(result) -> int:
    for row in result:
        return int(row[0])
    return 0


def clear_all(execute: Callable[..., object], specs: list[TableSpec] | None = None) -> None:
    """Deletes the loaded rows, children first. Used by the tests and by a manual reset."""
    for spec in reversed(SPECS if specs is None else specs):
        try:
            execute(f"DELETE FROM {SCHEMA}.{spec.table}")
        except Exception as error:  # noqa: BLE001 - SQLCODE 100 means the table was already empty
            if getattr(error, "sqlcode", None) != 100:
                raise
