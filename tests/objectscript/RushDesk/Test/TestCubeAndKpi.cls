Class RushDesk.Test.TestCubeAndKpi Extends RushDesk.Test.Base
{

Method TestCubeHoldsEveryDelivery()
{
    &sql(SELECT COUNT(*) INTO :facts FROM RushDesk_Data.DeliveryFact)
    do $$$AssertEquals(facts,1667,"1,667 delivered shipments have a purchase order")
    do $$$AssertEquals(##class(%DeepSee.Utils).%GetCubeFactCount("SupplierDeliveryCube"),facts,"the cube matches the table")
}

Method TestKpiMatchesTheFactTable()
{
    set value=##class(RushDesk.Util.Sco).KpiValue("RushDeskSupplierOnTime")
    &sql(SELECT SUM(OnTime), COUNT(*) INTO :ok, :n FROM RushDesk_Data.DeliveryFact)
    do $$$AssertEquals(value.values.%Get(0).details.rawValue,ok,"on-time deliveries")
    do $$$AssertEquals(value.values.%Get(0).details.baseValue,n,"all deliveries")
    do $$$AssertEquals(value.values.%Get(0).value,83,"83 percent of deliveries are on time")
}

Method TestKpiPerSupplier()
{
    set value=##class(RushDesk.Util.Sco).KpiValue("RushDeskSupplierOnTime","supplier")
    do $$$AssertEquals(value.values.%Size(),6,"one value per supplier")
    set found=""
    set iter=value.values.%GetIterator()
    while iter.%GetNext(,.v) { if v.label="Prairie Crunch Snacks" set found=v.value }
    do $$$AssertEquals(found,60,"Prairie Crunch Snacks delivers on time 60 percent of the time")
}

Method TestSupplierKpiAndSqlAgree()
{
    set value=##class(RushDesk.Util.Sco).KpiValue("RushDeskSupplierOnTime","supplier")
    set iter=value.values.%GetIterator()
    while iter.%GetNext(,.v) {
        &sql(SELECT COUNT(*), SUM(OnTime) INTO :n, :ok FROM RushDesk_Data.DeliveryFact WHERE SupplierName = :label)
        set label=v.label
        &sql(SELECT COUNT(*), SUM(OnTime) INTO :n, :ok FROM RushDesk_Data.DeliveryFact WHERE SupplierName = :label)
        do $$$AssertEquals(v.details.baseValue,n,label_": deliveries")
        do $$$AssertEquals(v.details.rawValue,ok,label_": on time")
    }
}

Method TestHumidityCubeHoldsTheReadings()
{
    &sql(SELECT COUNT(*) INTO :n FROM SC_Data.WarehouseHumidity)
    do $$$AssertTrue(n>=888,"the recorded series is stored")
    do $$$AssertEquals(##class(%DeepSee.Utils).%GetCubeFactCount("WarehouseHumidityCube"),n,"the cube matches the table")
}

Method TestDampHoursKpi()
{
    set value=##class(RushDesk.Util.Sco).KpiValue("RushDeskDampHoursAhead")
    do $$$AssertTrue(value.values.%Get(0).value>0,"damp hours are forecast")
}

}
