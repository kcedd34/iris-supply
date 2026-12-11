Class RushDesk.Test.TestConfig Extends RushDesk.Test.Base
{

Method TestDefaults()
{
    do $$$AssertEquals(##class(RushDesk.Config).Get("minShelfDays"),21,"three weeks of shelf life")
    do $$$AssertEquals(##class(RushDesk.Config).Get("humidityHigh"),80,"alert limit")
    do $$$AssertEquals(##class(RushDesk.Config).Get("warehouse"),"LOC-WARE-001","warehouse location")
}

Method TestAsOfDefaultsToTheSnapshot()
{
    set saved=##class(RushDesk.Config).Get("clock")
    do ##class(RushDesk.Config).Put("clock","snapshot")
    do $$$AssertEquals(##class(RushDesk.Config).AsOf(),"2026-12-11 09:00:00","snapshot moment")
    do ##class(RushDesk.Config).Put("clock",saved)
}

Method TestLiveClockFollowsTheServer()
{
    set saved=##class(RushDesk.Config).Get("clock")
    do ##class(RushDesk.Config).Put("clock","live")
    set now=##class(RushDesk.Config).AsOf()
    do ##class(RushDesk.Config).Put("clock",saved)
    do $$$AssertEquals($extract(now,1,10),$zdate($horolog,3),"today's date")
}

Method TestNormalize()
{
    do $$$AssertEquals(##class(RushDesk.Config).Normalize("2026-12-14"),"2026-12-14 00:00:00","date only")
    do $$$AssertEquals(##class(RushDesk.Config).Normalize("2026-12-14T08:30:00"),"2026-12-14 08:30:00","ISO form")
    do $$$AssertEquals(##class(RushDesk.Config).Normalize(" 2026-12-14 08:30:00 "),"2026-12-14 08:30:00","trimmed")
    do $$$AssertEquals(##class(RushDesk.Config).Normalize("yesterday"),"","words are refused")
    do $$$AssertEquals(##class(RushDesk.Config).Normalize("2026-13-45"),"","impossible date is refused")
    do $$$AssertEquals(##class(RushDesk.Config).Normalize(""),"","empty is refused")
}

Method TestOverrideWinsOverTheClock()
{
    do $$$AssertEquals(##class(RushDesk.Config).AsOf("2026-12-14"),"2026-12-14 00:00:00","explicit moment")
}

Method TestDateArithmetic()
{
    do $$$AssertEquals(##class(RushDesk.Config).DaysBetween("2026-12-11 23:00:00","2026-12-14 01:00:00"),3,"clock time is ignored")
    do $$$AssertEquals(##class(RushDesk.Config).AddDays("2026-12-11 09:00:00",21),"2027-01-01 09:00:00","three weeks on")
}

Method TestPutAndReset()
{
    do ##class(RushDesk.Config).Put("minShelfDays",7)
    do $$$AssertEquals(##class(RushDesk.Config).Get("minShelfDays"),7,"changed")
    do ##class(RushDesk.Config).Reset()
    do $$$AssertEquals(##class(RushDesk.Config).Get("minShelfDays"),21,"back to the default")
}

}
