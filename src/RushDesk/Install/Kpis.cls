/// Registers the Business KPIs with SCO, through the same implementation the REST API and the SCO screens use.
Class RushDesk.Install.Kpis
{

/// Creates each KPI that does not exist yet and returns the number created.
ClassMethod Run() As %Integer
{
    set created=0
    set defs=..Definitions()
    set iter=defs.%GetIterator()
    while iter.%GetNext(,.def) {
        if ..Exists(def.name) continue
        if ..Create(def) set created=created+1
    }
    quit created
}

ClassMethod Exists(name As %String) As %Boolean
{
    &sql(SELECT COUNT(*) INTO :n FROM SC_Core_Analytics_KPI.KpiDefinition WHERE name = :name)
    quit +$get(n)>0
}

ClassMethod Create(def As %DynamicObject) As %Boolean
{
    new %response,%request
    set %response=##class(%CSP.Response).%New()
    set %request=##class(%CSP.Request).%New()
    set home=$io
    set null="/dev/null"
    open null:"WNS":0
    use null
    try {
        do ##class(SC.Core.API.KPI.KpiApiImpl).CreateKpiDefinition(def)
    } catch ex {
    }
    use home
    close null
    quit +%response.Status<300
}

/// Thresholds follow the Business KPI convention of the Workbench: "watching" is yellow, "warning" is red.
ClassMethod Definitions() As %DynamicArray
{
    set a=[]
    do a.%Push({
        "name":"RushDeskSupplierOnTime","label":"Supplier on-time delivery",
        "description":"Share of delivered shipments that arrived on or before the purchase order's requested delivery date",
        "type":"DeepSee","status":"Active","watchingThreshold":90,"warningThreshold":80,"issueKpi":false,
        "baseObject":"SupplyShipment",
        "deepseeKpiSpec":{"namespace":"SC","cube":"SupplierDeliveryCube","valueType":"percentage",
            "kpiConditions":["[Outcome].[H1].[Result].&[On time]"],
            "kpiDimensions":[{"name":"supplier","label":"Supplier","cubeDimension":"[Supplier].[H1].[Name]"}]}})
    do a.%Push({
        "name":"RushDeskLateDeliveries","label":"Late deliveries",
        "description":"Delivered shipments that arrived after the requested delivery date",
        "type":"DeepSee","status":"Active","watchingThreshold":150,"warningThreshold":300,"issueKpi":false,
        "baseObject":"SupplyShipment",
        "deepseeKpiSpec":{"namespace":"SC","cube":"SupplierDeliveryCube","kpiMeasure":"LateCount","valueType":"raw",
            "kpiDimensions":[{"name":"supplier","label":"Supplier","cubeDimension":"[Supplier].[H1].[Name]"}]}})
    do a.%Push({
        "name":"RushDeskDampHoursAhead","label":"Damp hours ahead",
        "description":"Forecast hours at or above the humidity limit at the warehouse",
        "type":"DeepSee","status":"Active","watchingThreshold":6,"warningThreshold":12,"issueKpi":false,
        "baseObject":"WarehouseHumidity",
        "deepseeKpiSpec":{"namespace":"SC","cube":"WarehouseHumidityCube","kpiMeasure":"DampHours","valueType":"raw",
            "kpiConditions":["[Reading].[H1].[Kind].&[Forecast]"]}})
    do a.%Push({
        "name":"RushDeskPeakHumidity","label":"Peak humidity ahead",
        "description":"Highest forecast relative humidity at the warehouse",
        "type":"DeepSee","status":"Active","watchingThreshold":80,"warningThreshold":90,"issueKpi":false,
        "baseObject":"WarehouseHumidity",
        "deepseeKpiSpec":{"namespace":"SC","cube":"WarehouseHumidityCube","kpiMeasure":"PeakHumidity","valueType":"raw",
            "kpiConditions":["[Reading].[H1].[Kind].&[Forecast]"]}})
    quit a
}

}
