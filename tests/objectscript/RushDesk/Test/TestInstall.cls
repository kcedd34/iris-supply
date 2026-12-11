Class RushDesk.Test.TestInstall Extends RushDesk.Test.Base
{

Method TestDataModelObjectsExist()
{
    for name="WarehouseHumidity","WarehouseZone","LotPlacement","SupplierContact","HumiditySensitivity" {
        do $$$AssertTrue(##class(RushDesk.Install.Model).Exists(name),name_" is part of the SCO data model")
    }
}

Method TestDatasetIsLoaded()
{
    &sql(SELECT COUNT(*) INTO :po FROM SC_Data.PurchaseOrder)
    &sql(SELECT COUNT(*) INTO :inv FROM SC_Data.ProductInventory)
    &sql(SELECT COUNT(*) INTO :sup FROM SC_Data.Supplier)
    do $$$AssertEquals(po,1510,"purchase orders")
    do $$$AssertEquals(inv,120,"inventory lots")
    do $$$AssertEquals(sup,6,"suppliers")
}

Method TestLoaderDoesNotDuplicate()
{
    set counts=##class(RushDesk.Data.Loader).Run()
    set iter=counts.%GetIterator()
    set total=0
    while iter.%GetNext(,.rows) { set total=total+rows }
    do $$$AssertEquals(total,0,"a second load adds nothing")
}

Method TestInstallerCanRunAgain()
{
    &sql(SELECT COUNT(*) INTO :before FROM RushDesk_Data.DeliveryFact)
    do $$$AssertStatusOK(##class(RushDesk.Install.Run).Run(),"installer runs twice")
    &sql(SELECT COUNT(*) INTO :after FROM RushDesk_Data.DeliveryFact)
    do $$$AssertEquals(after,before,"no duplicate facts")
    &sql(SELECT COUNT(*) INTO :items FROM Ens_Config.Item WHERE Name = 'RushDesk.WeatherService')
    do $$$AssertEquals(items,1,"the weather service is added once")
}

Method TestWebApplicationsAreRegistered()
{
    do $$$AssertTrue(##class(%CSP.Request).%New()'="","request class available")
    new $namespace
    set $namespace="%SYS"
    do $$$AssertTrue(##class(Security.Applications).Exists("/api/rushdesk"),"API application")
    do $$$AssertTrue(##class(Security.Applications).Exists("/rushdesk"),"UI application")
}

Method TestKpisAreRegistered()
{
    for name="RushDeskSupplierOnTime","RushDeskLateDeliveries","RushDeskDampHoursAhead","RushDeskPeakHumidity" {
        do $$$AssertTrue(##class(RushDesk.Install.Kpis).Exists(name),name_" is a Business KPI")
    }
}

}
