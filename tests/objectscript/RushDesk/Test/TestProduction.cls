/// Error statistics of the production (idea DPI-I-772).
Class RushDesk.Test.TestProduction Extends RushDesk.Test.Base
{

Method TestStatisticsReadFromTheWebApplication()
{
    set body=..Get("/v1/production?hours=720",.status)
    do $$$AssertEquals(status,200,"200")
    do $$$AssertEquals(body.problems.%Size(),0,"the web role may read the event log, headers and items")
    do $$$AssertEquals(body.production.state,"running","the production runs")
    do $$$AssertEquals(body.bucket,"day","a long window is bucketed by day")
    do $$$AssertTrue(body.totals.errors>=0&&(body.totals.warnings>=0),"counts are numbers")
}

Method TestEveryConfiguredHostIsListed()
{
    set body=..Get("/v1/production",.status)
    set found=0
    set iter=body.items.%GetIterator()
    while iter.%GetNext(,.item) { if item.name="RushDesk.WeatherService" set found=1 }
    do $$$AssertTrue(found,"the weather service appears even when it logged nothing")
    do $$$AssertTrue(body.items.%Size()>=12,"the SCO hosts are there too")
}

Method TestShortWindowsAreBucketedByHour()
{
    set body=..Get("/v1/production?hours=24",.status)
    do $$$AssertEquals(body.bucket,"hour","24 hours is hourly")
    do $$$AssertEquals(body.hours,24,"window echoed")
}

Method TestWindowIsClamped()
{
    set body=..Get("/v1/production?hours=999999",.status)
    do $$$AssertEquals(body.hours,2160,"capped at 90 days")
}

Method TestSummaryCountsMatchTheEventLog()
{
    set stats=##class(RushDesk.Production.Stats).Summary(720)
    &sql(SELECT COUNT(*) INTO :errors FROM Ens_Util.Log WHERE Type = 2 AND TimeLogged >= DATEADD('hh',-720,GETUTCDATE()))
    do $$$AssertEquals(stats.totals.errors,errors,"the error count equals the log")
    set sum=0
    set iter=stats.items.%GetIterator()
    while iter.%GetNext(,.item) { set sum=sum+item.errors }
    do $$$AssertEquals(sum,errors,"the hosts add up to the total")
}

Method TestTheBiKpiHasOneRowPerHostThatLogged()
{
    set rs=##class(%SQL.Statement).%ExecDirect(,"SELECT COUNT(DISTINCT %EXACT(ConfigName)) FROM Ens_Util.Log WHERE Type IN (2, 3, 6) AND ConfigName IS NOT NULL")
    do rs.%Next()
    set hosts=rs.%GetData(1)
    // Run the SQL the KPI is defined with.
    set stream=##class(%Dictionary.CompiledXData).%OpenId("RushDesk.Production.ErrorsKpi||KPI").Data
    set xml=stream.Read(32000)
    set sql=$piece($piece(xml,"sql=""",2),"""",1)
    do $$$AssertTrue(sql["Ens_Util.Log","the KPI reads the event log")
    set rs=##class(%SQL.Statement).%ExecDirect(,sql)
    do $$$AssertEquals(rs.%SQLCODE,0,"the KPI query is valid")
    set rows=0
    while rs.%Next() { set rows=rows+1 }
    do $$$AssertEquals(rows,hosts,"one row per host, with its original spelling")
}

}
