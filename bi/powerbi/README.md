# Power BI report: who to call on Monday

A free Power BI Desktop report that reads SCO directly (no RushDesk code in between): the Business KPI
`RushDeskSupplierOnTime` from the KPI API, and the suppliers and supply shipments from the Data API.
It answers Sam's first question: **which supplier do I call, and which shipments are late?**

## Build it (about 10 minutes)

Power BI Desktop is free (Windows). With SCO running (`docker compose up -d --build`, port 52773 on localhost):

1. **Get data > Blank query > Advanced Editor.** Paste `queries/Suppliers.pq`, name the query `Suppliers`. Repeat for
   `queries/Shipments.pq` (`Shipments`) and `queries/SupplierOnTime.pq` (`SupplierOnTime`).
2. When asked, choose **Basic** authentication for `http://localhost:52773`, user `SuperUser`, password `SYS`, and keep the
   default level (the host). Allow the HTTP connection. Click **Close & Apply**.
3. **Model view:** relate `Shipments[supplierId]` to `Suppliers[uid]`, and `SupplierOnTime[Supplier]` to `Suppliers[name]`
   (many to one, single direction, from the fact table to `Suppliers`).
4. **New measure:** add the four measures in `measures.dax` to the `Shipments` table.
5. **Report page "Who to call"**:
   - Slicer: `Suppliers[name]`.
   - Clustered bar: axis `Suppliers[name]`, value `On-time %`. Colour the bars under 90% red (Format > Bars > fx).
   - Cards: `On the road`, `Late on the road`, `Worst days late`.
   - Table: `Suppliers[name]`, `Shipments[uid]`, `Shipments[requestedTimeOfArrival]`, `Shipments[estimatedTimeOfArrival]`,
     `Shipments[DaysLate]`. Visual-level filters: `OnTheRoad` is True and `IsLate` is True. Sort by `DaysLate` descending.
6. Click a bar or pick a supplier: the cards and the table follow. Save as `bi/powerbi/RushDesk.pbix` and add a screenshot.

## What Sam sees

Prairie Crunch Snacks (60%) and Golden Oven Bakery (64%) are under the 90% line. Picking one lists its shipments still on the
road that are due after the requested date, with how many days late, so the call starts with the worst one.

## Numbers to check

On the snapshot data: 1,777 shipments, **110 on the road**, **27 of them late**, worst **5 days late**. On-time share by supplier: Prairie Crunch Snacks 60%, Golden Oven Bakery 64%, the other four 90% or better.

## Notes

- The data API pages from `pageIndex=0`. The queries stop at the first empty page.
- The report reads SCO over HTTP on localhost with basic authentication; nothing is written back.
