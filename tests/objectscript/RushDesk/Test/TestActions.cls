/// Today's list: money at stake, and tracking, closing and reopening the issue behind an action.
Class RushDesk.Test.TestActions Extends RushDesk.Test.Base
{

/// The refresh must use the recorded series, so the data the other tests and the screens rely on stays the same.
Method OnBeforeAllTests() As %Status
{
    set ^RushDesk.Test("weatherMode")=$get(^RushDesk.Config("weatherMode"),"auto")
    set ^RushDesk.Config("weatherMode")="replay"
    quit $$$OK
}

Method OnAfterAllTests() As %Status
{
    set ^RushDesk.Config("weatherMode")=$get(^RushDesk.Test("weatherMode"),"auto")
    kill ^RushDesk.Test("weatherMode")
    do ##class(RushDesk.Util.Sco).DeleteIssue("RD-EXPIRED")
    do ..DropHumidityIssues()
    quit $$$OK
}

Method TestActionsCarryTheirValueAndAreRankedByIt()
{
    set body=..Get("/v1/brief",.status)
    do $$$AssertEquals(status,200,"200")
    set previous=999999999,ordered=1,priced=1
    set iter=body.actions.%GetIterator()
    while iter.%GetNext(,.action) {
        if action.issueStatus'="closed" {
            if action.valueAtRisk>previous set ordered=0
            set previous=action.valueAtRisk
        }
        if (action.valueBasis="")||(action.issueUid="") set priced=0
    }
    do $$$AssertTrue(ordered,"open actions run from the most to the least money")
    do $$$AssertTrue(priced,"each action says what its figure covers and which issue backs it")
}

Method TestTrackCloseAndReopenAnAction()
{
    do ##class(RushDesk.Util.Sco).DeleteIssue("RD-EXPIRED")
    do ..Request("POST","/api/rushdesk/v1/actions/expired/track",.status,.body)
    do $$$AssertEquals(status,201,"first tracking creates the issue")
    do $$$AssertEquals(##class(RushDesk.Util.Sco).StatusOf("RD-EXPIRED"),"open","it is open in SCO")
    do ..Request("POST","/api/rushdesk/v1/actions/expired/track",.status,.body)
    do $$$AssertEquals(status,200,"tracking again changes nothing")
    do $$$AssertTrue('body.created,"not created twice")
    do ..Request("POST","/api/rushdesk/v1/issues/RD-EXPIRED/close",.status,.body)
    do $$$AssertEquals(status,200,"closed")
    do $$$AssertEquals(##class(RushDesk.Util.Sco).StatusOf("RD-EXPIRED"),"closed","closed in SCO")
    do $$$AssertEquals(##class(RushDesk.Util.Sco).ResolutionOf("RD-EXPIRED"),"Marked done in RushDesk","with a resolution note")
    set brief=..Get("/v1/brief",.status)
    set seen=""
    set iter=brief.actions.%GetIterator()
    while iter.%GetNext(,.action) { if action.id="expired" set seen=action.issueStatus }
    do $$$AssertEquals(seen,"closed","the list shows it as done")
    do ..Request("POST","/api/rushdesk/v1/issues/RD-EXPIRED/reopen",.status,.body)
    do $$$AssertEquals(status,200,"reopened")
    do $$$AssertEquals(##class(RushDesk.Util.Sco).StatusOf("RD-EXPIRED"),"open","open again")
}

Method TestOnlyIssuesOfThisApplicationCanBeChanged()
{
    do ..Request("POST","/api/rushdesk/v1/issues/SOMETHING-ELSE/close",.status,.body)
    do $$$AssertEquals(status,404,"foreign issues are refused")
    do ..Request("POST","/api/rushdesk/v1/issues/RD-NOT-TRACKED/close",.status,.body)
    do $$$AssertEquals(status,404,"an untracked action has no issue to close")
    do ..Request("POST","/api/rushdesk/v1/actions/nope/track",.status,.body)
    do $$$AssertEquals(status,404,"unknown action")
    do $$$AssertEquals(body.error,"action_not_found","error code")
}

Method TestADoneDampAlertIsNotRaisedAgainByTheRefresh()
{
    do ..DropHumidityIssues()
    do ..Request("POST","/api/rushdesk/v1/humidity/refresh",.status,.body)
    set uid=""
    set rs=##class(%SQL.Statement).%ExecDirect(,"SELECT TOP 1 uid FROM SC_Data.Issue WHERE source = 'RushDesk Humidity' AND status <> 'closed' ORDER BY uid")
    if rs.%Next() set uid=rs.%Get("uid")
    do $$$AssertTrue(uid'="","the refresh raised at least one alert")
    do ..Request("POST","/api/rushdesk/v1/issues/"_uid_"/close",.status,.body)
    do $$$AssertEquals(status,200,"marked done")
    do ..Request("POST","/api/rushdesk/v1/humidity/refresh",.status,.body)
    do $$$AssertEquals(##class(RushDesk.Util.Sco).StatusOf(uid),"closed","still closed after a refresh")
}

Method TestEveryChangeIsLoggedWithTheListBeforeAndAfter()
{
    do ##class(RushDesk.Util.Sco).DeleteIssue("RD-EXPIRED")
    do ..Request("POST","/api/rushdesk/v1/actions/expired/track",.status,.body)
    do ..Request("POST","/api/rushdesk/v1/issues/RD-EXPIRED/close",.status,.body)
    set log=..Get("/v1/activity?limit=5",.status)
    do $$$AssertEquals(status,200,"200")
    set done=log.entries.%Get(0)
    do $$$AssertEquals(done.kind,"done","the last change is the close")
    do $$$AssertEquals(done.uid,"RD-EXPIRED","for that issue")
    do $$$AssertEquals(done.user,"demo","by the signed-in user")
    do $$$AssertEquals(done.after.open,done.before.open-1,"one fewer open issue")
    set tracked=log.entries.%Get(1)
    do $$$AssertEquals(tracked.kind,"tracked","before it, the tracking")
    do $$$AssertEquals(tracked.after.open,tracked.before.open+1,"one more open issue")
    do ..Request("POST","/api/rushdesk/v1/issues/RD-EXPIRED/reopen",.status,.body)
    set log=..Get("/v1/activity?limit=5",.status)
    do $$$AssertEquals(log.entries.%Get(0).kind,"reopened","reopening is logged too")
}

}
