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
    do ..Step("humidity cube class",..LoadHumidityCube())
    do ..Step("humidity cube",##class(RushDesk.Cube.Humidity).Build())
    do ..Step("KPIs",##class(RushDesk.Install.Kpis).Run())
    do ..Step("production",##class(RushDesk.Install.Production).Run())
    if withData do ..Step("humidity issues",##class(RushDesk.Humidity.Service).Evaluate().%ToJSON())
    do ..Step("reporting views",##class(RushDesk.Install.Views).Run())
    do ..Step("analytics dashboard",##class(RushDesk.Install.Dashboard).Run())
    do ..Step("web applications",##class(RushDesk.Install.WebApp).Run())
    do ..Step("privileges",##class(RushDesk.Install.Privileges).Run())
    do ..Step("sign-in accounts",##class(RushDesk.Install.Users).Seed())
    do ..Step("accounts",##class(RushDesk.Install.Security).Relax())
    quit $$$OK
}

/// The humidity cube reads a class that the data model API creates, so it is compiled after Model.Run
/// and is kept outside the package that is compiled up front.
ClassMethod LoadHumidityCube() As %String
{
    set st=$system.OBJ.Load(##class(RushDesk.Config).DataDir("cubes/RushDesk.Cube.Humidity.cls"),"ck-d")
    quit $select($$$ISOK(st):"ok",1:$system.Status.GetErrorText(st))
}

/// Entry point for an IPM install: records where the files were copied, then installs.
ClassMethod FromModule(home As %String) As %Status
{
    if $extract(home,*)="/" set home=$extract(home,1,*-1)
    set ^RushDesk.Config("home")=home
    set st=..Run()
    // SQL DDL (the reporting views) ends the transaction IPM opened around the load. IPM commits it afterwards,
    // so one is opened again here to leave it in the state it expects.
    if $tlevel=0 tstart
    quit st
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
