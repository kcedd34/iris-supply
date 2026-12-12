/// Builds the warehouse dashboard in InterSystems IRIS Business Intelligence, next to the SCO cubes it reads.
/// Open it at /csp/sys/exp/_DeepSee.UserPortal.DashboardViewer.zen?$NAMESPACE=SC&DASHBOARD=RushDesk/Warehouse.dashboard
Class RushDesk.Install.Dashboard
{

Parameter FOLDER = "RushDesk";

Parameter DASHBOARD = "Warehouse";

ClassMethod Run() As %Status
{
    set st=$$$OK
    // Start from nothing, so renamed widgets do not leave old pivots behind.
    &sql(DELETE FROM %DeepSee_Dashboard.Pivot WHERE folderName = 'RushDesk')
    set widgets=..Widgets()
    set iter=widgets.%GetIterator()
    while iter.%GetNext(,.w) {
        // A widget fed by a KPI needs no pivot definition.
        if w.%IsDefined("kpi") continue
        set st=..Pivot(w.name,w.cube,w.mdx)
        if $$$ISERR(st) quit
    }
    if $$$ISERR(st) quit st
    quit ..Board(widgets)
}

ClassMethod Pivot(name As %String, cube As %String, mdx As %String) As %Status
{
    set full=..#FOLDER_"/"_name
    &sql(DELETE FROM %DeepSee_Dashboard.Pivot WHERE folderName = 'RushDesk' AND name = :name)
    set pivot=##class(%DeepSee.Dashboard.Pivot).%New()
    set pivot.fullName=full
    set pivot.cubeName=cube
    set pivot.mdx=mdx
    set pivot.title=name
    quit pivot.%Save()
}

ClassMethod Board(widgets As %DynamicArray) As %Status
{
    set full=..#FOLDER_"/"_..#DASHBOARD
    &sql(DELETE FROM %DeepSee_Dashboard.Definition WHERE folderName = 'RushDesk' AND name = 'Warehouse')
    set board=##class(%DeepSee.Dashboard.Definition).%New()
    set board.fullName=full
    set board.title="RushDesk warehouse"
    set board.description="Supplier delivery, expiring stock, humidity and store orders on one screen"
    set board.gridRows=16
    set board.gridCols=12
    set board.snapTo=1
    set board.snapGrid=1
    set board.shared=1
    set board.public=1
    set iter=widgets.%GetIterator()
    while iter.%GetNext(,.w) {
        set widget=##class(%DeepSee.Dashboard.Widget).%New()
        set widget.name=w.title
        set widget.title=w.title
        set widget.type="pivot"
        set widget.subtype=w.subtype
        set widget.subtypeClass=w.subtypeClass
        set widget.dataSource=$select(w.%IsDefined("kpi"):w.kpi_".kpi",1:..#FOLDER_"/"_w.name_".pivot")
        set widget.width=200
        set widget.height=200
        set widget.showToolbar=1
        set widget.homeRowL=w.row
        set widget.homeColL=w.col
        set widget.rowSpanL=w.rows
        set widget.colSpanL=w.cols
        do board.widgets.Insert(widget)
    }
    quit board.%Save()
}

ClassMethod Widgets() As %DynamicArray
{
    set a=[]
    do a.%Push({"name":"Supplier on-time rate","title":"On-time delivery by supplier (%)","cube":"SupplierDeliveryCube","subtype":"barChart","subtypeClass":"barChart","row":0,"col":0,"rows":4,"cols":6,
        "mdx":"WITH MEMBER [Measures].[On time %] AS '100*[Measures].[OnTimeCount]/[Measures].[Deliveries]' SELECT NON EMPTY [Measures].[On time %] ON 0, NON EMPTY [Supplier].[H1].[Name].Members ON 1 FROM [SupplierDeliveryCube]"})
    do a.%Push({"name":"Late deliveries by week","title":"Late deliveries by week","cube":"SupplierDeliveryCube","subtype":"lineChart","subtypeClass":"lineChart","row":0,"col":6,"rows":4,"cols":6,
        "mdx":"SELECT NON EMPTY [Measures].[LateCount] ON 0, NON EMPTY [RequestedDate].[H1].[Week].Members ON 1 FROM [SupplierDeliveryCube]"})
    do a.%Push({"name":"Stock by expiration status","title":"Inventory by expiration status","cube":"ProductInventoryCube","subtype":"pieChart","subtypeClass":"pieChart","row":4,"col":0,"rows":4,"cols":4,
        "mdx":"SELECT NON EMPTY [Measures].[totalQuantity] ON 0, NON EMPTY [expirationStatus].[H1].[status].Members ON 1 FROM [ProductInventoryCube]"})
    do a.%Push({"name":"Revenue by product","title":"Revenue by product","cube":"SalesOrderLineCube","subtype":"barChart","subtypeClass":"barChart","row":4,"col":4,"rows":4,"cols":4,
        "mdx":"SELECT NON EMPTY [Measures].[lineValue] ON 0, NON EMPTY [productFamily].[H1].[productName].Members ON 1 FROM [SalesOrderLineCube]"})
    do a.%Push({"name":"Orders against requested date","title":"Store orders against the requested date","cube":"SalesOrderCube","subtype":"pieChart","subtypeClass":"pieChart","row":4,"col":8,"rows":4,"cols":4,
        "mdx":"SELECT NON EMPTY [Measures].[%COUNT] ON 0, NON EMPTY [latestDeliveryVsRequested].[H1].[status].Members ON 1 FROM [SalesOrderCube]"})
    do a.%Push({"name":"Humidity by day","title":"Humidity by day (%)","cube":"WarehouseHumidityCube","subtype":"lineChart","subtypeClass":"lineChart","row":8,"col":0,"rows":4,"cols":8,
        "mdx":"SELECT NON EMPTY {[Measures].[PeakHumidity],[Measures].[AvgHumidity]} ON 0, NON EMPTY [Time].[H1].[Day].Members ON 1 FROM [WarehouseHumidityCube]"})
    do a.%Push({"name":"Hours by humidity band","title":"Hours by humidity band","cube":"WarehouseHumidityCube","subtype":"barChart","subtypeClass":"barChart","row":8,"col":8,"rows":4,"cols":4,
        "mdx":"SELECT NON EMPTY [Measures].[Hours] ON 0, NON EMPTY [Band].[H1].[Band].Members ON 1 FROM [WarehouseHumidityCube]"})
    // The production error statistics, from the KPI in RushDesk.Production.ErrorsKpi.
    do a.%Push({"name":"Production errors by host","title":"Production errors by host","kpi":"RushDesk Production Errors","subtype":"pivot","subtypeClass":"pivot","row":12,"col":0,"rows":4,"cols":12})
    quit a
}

}
