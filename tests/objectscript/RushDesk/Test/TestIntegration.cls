Class RushDesk.Test.TestIntegration Extends RushDesk.Test.Base
{

Method OnAfterAllTests() As %Status
{
    do ##class(RushDesk.Config).Put("weatherMode","auto")
    quit $$$OK
}

Method Run(asOf As %String) As %DynamicObject
{
    set status=##class(Ens.Director).CreateBusinessService("RushDesk.WeatherService",.service)
    do $$$AssertStatusOK(status,"service created")
    set status=service.ProcessInput(##class(Ens.StringRequest).%New(asOf),.output)
    do $$$AssertStatusOK(status,"service ran")
    quit {}.%FromJSON(output.StringValue)
}

Method TestProductionIsRunning()
{
    do $$$AssertTrue(##class(Ens.Director).IsProductionRunning("SC.Core.BP.SCDefaultProduction"),"the SCO production runs")
}

Method TestReplayModeUsesTheRecordedSeries()
{
    do ##class(RushDesk.Config).Put("weatherMode","replay")
    set result=..Run("2026-12-11 09:00:00")
    do $$$AssertEquals(result.source,"replay","recorded series")
    do $$$AssertEquals(result.readings,888,"every recorded hour")
}

Method TestAutoModeFallsBackWhenTheNetworkFails()
{
    do ##class(RushDesk.Config).Put("weatherMode","auto")
    // An unreachable host makes the live call fail; the process must still finish with the recorded series.
    set prod=##class(Ens.Config.Production).%OpenId("SC.Core.BP.SCDefaultProduction")
    set item=""
    for i=1:1:prod.Items.Count() { if prod.Items.GetAt(i).Name="RushDesk.OpenMeteoOperation" set item=prod.Items.GetAt(i) }
    do $$$AssertTrue($isobject(item),"the live operation is configured")
    set original=item.GetModifiedSetting("HTTPServer",.found)
    do ..SetServer(item,"unreachable.invalid")
    set result=..Run("2026-12-11 09:00:00")
    do ..SetServer(item,"api.open-meteo.com")
    do $$$AssertEquals(result.source,"replay","fell back to the recorded series")
}

Method SetServer(item As Ens.Config.Item, host As %String)
{
    for i=1:1:item.Settings.Count() {
        if item.Settings.GetAt(i).Name="HTTPServer" set item.Settings.GetAt(i).Value=host
    }
    do item.%Save()
    do ##class(Ens.Director).UpdateProduction(10)
}

Method TestRefreshEndpointRunsTheSameFlow()
{
    do ##class(RushDesk.Config).Put("weatherMode","replay")
    do ..Request("POST","/api/rushdesk/v1/humidity/refresh",.status,.body)
    do $$$AssertEquals(status,200,"refresh answers")
    do $$$AssertEquals(body.source,"replay","through the production")
}

}
