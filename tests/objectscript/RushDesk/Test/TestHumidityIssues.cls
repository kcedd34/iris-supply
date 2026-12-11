Class RushDesk.Test.TestHumidityIssues Extends RushDesk.Test.Base
{

Method OnBeforeAllTests() As %Status
{
    do ##class(RushDesk.Humidity.Service).LoadReplay("2026-12-11 09:00:00")
    do ..DropHumidityIssues()
    quit $$$OK
}

Method OnAfterAllTests() As %Status
{
    do ..DropHumidityIssues()
    quit $$$OK
}

Method TestFridayRaisesOneIssuePerSpell()
{
    do ..DropHumidityIssues()
    set result=##class(RushDesk.Humidity.Service).Evaluate("2026-12-11 09:00:00")
    do $$$LogMessage(result.%ToJSON())
    do $$$AssertEquals(result.spells,4,"four damp spells")
    do $$$AssertEquals(result.created,4,"four issues created")
    do $$$AssertTrue(##class(RushDesk.Util.Sco).Exists("HUM-2026121318-LOC-WARE-001"),"the storm has an issue")
    &sql(SELECT severity, urgency, issueCategory, status INTO :sev, :urg, :cat, :st FROM SC_Data.Issue WHERE uid = 'HUM-2026121318-LOC-WARE-001')
    do $$$AssertEquals(sev,1,"a 96 percent peak for 37 hours is critical")
    do $$$AssertEquals(cat,"Humidity","category")
    do $$$AssertEquals(st,"open","open")
}

Method TestEvaluatingAgainDoesNotDuplicate()
{
    do ..DropHumidityIssues()
    do ##class(RushDesk.Humidity.Service).Evaluate("2026-12-11 09:00:00")
    set result=##class(RushDesk.Humidity.Service).Evaluate("2026-12-11 09:00:00")
    do $$$AssertEquals(result.created,0,"nothing new")
    do $$$AssertEquals(result.updated,4,"the four are refreshed")
    &sql(SELECT COUNT(*) INTO :n FROM SC_Data.Issue WHERE source = 'RushDesk Humidity')
    do $$$AssertEquals(n,4,"still four issues")
}

Method TestIssueDescriptionFitsTheSco()
{
    do ..DropHumidityIssues()
    do ##class(RushDesk.Humidity.Service).Evaluate("2026-12-11 09:00:00")
    &sql(SELECT description, issueData INTO :d, :data FROM SC_Data.Issue WHERE uid = 'HUM-2026121318-LOC-WARE-001')
    do $$$AssertTrue($length(d)<=128,"description within 128 characters")
    do $$$AssertTrue($length(data)<=512,"issue data within 512 characters")
    do $$$AssertEquals({}.%FromJSON(data).peak,96,"the peak is in the issue data")
}

Method TestMondayClosesTheSpellsThatEnded()
{
    do ..DropHumidityIssues()
    do ##class(RushDesk.Humidity.Service).Evaluate("2026-12-11 09:00:00")
    set result=##class(RushDesk.Humidity.Service).Evaluate("2026-12-14 08:00:00")
    do $$$AssertEquals(result.closed,3,"three spells are over")
    do $$$AssertEquals(##class(RushDesk.Util.Sco).StatusOf("HUM-2026121023-LOC-WARE-001"),"closed","ended spell is closed")
    do $$$AssertEquals(##class(RushDesk.Util.Sco).StatusOf("HUM-2026121318-LOC-WARE-001"),"open","the running storm stays open")
}

Method TestAClosedAlertIsRaisedAgainWhenTheForecastReturns()
{
    do ..DropHumidityIssues()
    do ##class(RushDesk.Humidity.Service).Evaluate("2026-12-11 09:00:00")
    do ##class(RushDesk.Humidity.Service).Evaluate("2026-12-14 08:00:00")
    set result=##class(RushDesk.Humidity.Service).Evaluate("2026-12-11 09:00:00")
    do $$$AssertEquals(result.created,3,"the three closed alerts are raised again")
    do $$$AssertEquals(##class(RushDesk.Util.Sco).StatusOf("HUM-2026121023-LOC-WARE-001"),"open","reopened")
}

Method TestNoSpellNoIssue()
{
    do ..DropHumidityIssues()
    set result=##class(RushDesk.Humidity.Service).Evaluate("2026-11-01 09:00:00")
    do $$$AssertEquals(result.spells,0,"no damp spell near 1 November in the stored series")
    do $$$AssertEquals(result.created,0,"no issue")
}

Method TestIngestUpdatesInPlace()
{
    do ..DropHumidityIssues()
    set readings=[{"observedAt":"2030-01-01 00:00:00","relativeHumidity":50,"isForecast":0,"source":"test"}]
    do ##class(RushDesk.Humidity.Service).Ingest(readings,"LOC-TEST")
    set readings=[{"observedAt":"2030-01-01 00:00:00","relativeHumidity":55,"temperatureC":3,"isForecast":0,"source":"test"}]
    do ##class(RushDesk.Humidity.Service).Ingest(readings,"LOC-TEST")
    &sql(SELECT COUNT(*), MAX(relativeHumidity) INTO :n, :rh FROM SC_Data.WarehouseHumidity WHERE locationId = 'LOC-TEST')
    do $$$AssertEquals(n,1,"one row")
    do $$$AssertEquals(rh,55,"updated value")
    &sql(DELETE FROM SC_Data.WarehouseHumidity WHERE locationId = 'LOC-TEST')
}

}
