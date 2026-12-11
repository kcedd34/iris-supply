/// Installs RushDesk on a Supply Chain Orchestrator instance: data model objects, dataset, cubes, KPIs,
/// weather integration, issues, web applications and privileges. Safe to run again.
Class RushDesk.Install.Run
{

ClassMethod Run(withData As %Boolean = 1) As %Status
{
    set $namespace="SC"
    set st=##class(RushDesk.Install.Model).Run()
    if $$$ISERR(st) quit st
    if withData {
        do ..Step("dataset",##class(RushDesk.Data.Loader).Run().%ToJSON())
        do ..Step("extended dataset",##class(RushDesk.Data.Loader).RunExtended().%ToJSON())
        do ..Step("delivery facts",##class(RushDesk.Delivery.Builder).Run())
        do ..Step("native cubes",..BuildNativeCubes())
        do ..Step("weather replay",##class(RushDesk.Humidity.Service).LoadReplay())
    }
    do ..Step("humidity cube",##class(RushDesk.Cube.Humidity).Build())
    do ..Step("KPIs",##class(RushDesk.Install.Kpis).Run())
    do ..Step("production",##class(RushDesk.Install.Production).Run())
    if withData do ..Step("humidity issues",##class(RushDesk.Humidity.Service).Evaluate().%ToJSON())
    do ..Step("web applications",##class(RushDesk.Install.WebApp).Run())
    do ..Step("privileges",##class(RushDesk.Install.Privileges).Run())
    do ..Step("accounts",##class(RushDesk.Install.Security).Relax())
    quit $$$OK
}

/// The SCO cubes the SCO dashboards read.
ClassMethod BuildNativeCubes() As %String
{
    set built=""
    for cube="SupplyShipmentCube","ProductInventoryCube","SalesOrderCube","SalesOrderLineCube","SalesShipmentCube" {
        // SCO synchronises its own cubes in the background, which can hold a cube's lock for a moment.
        for try=1:1:5 {
            set st=##class(%DeepSee.Utils).%BuildCube(cube,0,0)
            if $$$ISOK(st) quit
            hang 3
        }
        set built=built_cube_"="_$select($$$ISOK(st):"ok",1:"locked")_" "
    }
    quit built
}

ClassMethod Step(name As %String, result As %String)
{
    write "[rushdesk] ",name,": ",result,!
}

}
