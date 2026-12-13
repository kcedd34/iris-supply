# Power BI report: who to call on Monday

A free Power BI Desktop report that reads SCO directly (no RushDesk code in between): the Business KPI
`RushDeskSupplierOnTime` from the KPI API, and the suppliers and supply shipments from the Data API.
It answers Sam's first question: **which supplier do I call, and which shipments are late?**

## Open the ready project (2 minutes)

`RushDesk.pbip` is a Power BI Project: the model (tables, relationships, measures) and the "Who to call" page are text files.

1. Install **Power BI Desktop** (free, Windows). Turn on **File > Options > Preview features > Power BI Project (.pbip) save option** and **Store reports using enhanced metadata format (PBIR)**, then restart it.
2. Start SCO: `docker compose up -d --build` (port 52773 on localhost).
3. **File > Open report > Browse**, pick `bi/powerbi/RushDesk.pbip`.
4. Press **Refresh**. When asked, choose **Basic** authentication for `http://localhost:52773`, user `SuperUser`, password `SYS`, and allow the HTTP connection.
5. **File > Save as** `bi/powerbi/RushDesk.pbix`, and add a screenshot of the page as `docs-assets/powerbi.png`.

The data source is the parameter `BaseUrl` (Home > Transform data > Manage parameters). It defaults to `http://localhost:52773`; change it if SCO runs elsewhere. The SCO APIs are not public on the demo server, so the report reads a local container.

If Desktop reports a problem opening the project, build it by hand below. It takes about 10 minutes.

## Build it by hand

1. **Get data > Blank query > Advanced Editor.** First create a text parameter `BaseUrl` = `http://localhost:52773`. Then paste each file of `queries/` into a query of the same name: `Suppliers`, `Shipments`, `LateShipments`, `SupplierOnTime`.
2. Choose **Basic** authentication for `http://localhost:52773` (`SuperUser` / `SYS`). Allow HTTP. **Close & Apply**.
3. **Model view:** relate `Shipments[supplierId]`, `LateShipments[supplierId]` to `Suppliers[uid]`, and `SupplierOnTime[Supplier]` to `Suppliers[name]` (many to one, single direction).
4. **New measures:** the three `Shipments` measures and `On-time %` of `measures.dax`.
5. **Page "Who to call":**
   - Slicer: `Suppliers[name]`.
   - Clustered bar: axis `Suppliers[name]`, value `On-time %`.
   - Cards: `On the road`, `Late on the road`, `Worst days late`.
   - Table: `Suppliers[name]`, `LateShipments[uid]`, `requestedTimeOfArrival`, `estimatedTimeOfArrival`, `DaysLate`, sorted by `DaysLate` descending.

## What Sam sees

Prairie Crunch Snacks (60%) and Golden Oven Bakery (64%) are under the 90% line. Picking one lists its shipments still on the
road that are due after the requested date, with how many days late, so the call starts with the worst one.

## Numbers to check

On the snapshot data: 1,777 shipments, **110 on the road**, **27 of them late**, worst **5 days late**. On-time share by supplier: Prairie Crunch Snacks 60%, Golden Oven Bakery 64%, the other four 90% or better.

## Notes

- The data API pages from `pageIndex=0`. The queries stop at the first empty page.
- The report reads SCO over HTTP on localhost with basic authentication; nothing is written back.
