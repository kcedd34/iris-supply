/// Thin wrappers over the Supply Chain Orchestrator REST implementations, callable from a background job.
/// The SCO implementations set an HTTP status on %response, so a throw-away request and response are supplied.
Class RushDesk.Util.Sco
{

/// Runs a SCO API call with a private %request/%response pair so nothing leaks into the caller.
ClassMethod Context() [ Private ]
{
    set %response=##class(%CSP.Response).%New()
    set %request=##class(%CSP.Request).%New()
}

/// Creates an issue. Returns the HTTP status SCO reported (201 on success).
ClassMethod CreateIssue(body As %DynamicObject, Output message As %String) As %Integer
{
    new %response,%request
    do ..Context()
    set result=##class(SC.Core.API.Data.IssueApiImpl).CreateIssue(body)
    set message=$select($isobject(result):result.%ToJSON(),1:"")
    quit +%response.Status
}

/// Updates the fields given in body on an existing issue.
ClassMethod UpdateIssue(uid As %String, body As %DynamicObject) As %Integer
{
    new %response,%request
    do ..Context()
    do ##class(SC.Core.API.Data.IssueApiImpl).UpdateIssue(uid,body)
    quit +%response.Status
}

ClassMethod DeleteIssue(uid As %String) As %Integer
{
    new %response,%request
    do ..Context()
    do ##class(SC.Core.API.Data.IssueApiImpl).DeleteIssue(uid)
    quit +%response.Status
}

/// Closes an issue the way the SCO screen does, with a resolution note. Returns the HTTP status (200 on success).
ClassMethod CloseIssue(uid As %String, note As %String, Output message As %String) As %Integer
{
    new %response,%request
    do ..Context()
    set body={"resolutionNote":(note),"resolutionType":"noLongerValid"}
    set code=""
    set result=##class(SC.Core.API.KPI.IssueApiImpl).CloseIssue(uid,body,.code)
    set message=$select($isobject(result):result.%ToJSON(),1:$get(result))
    quit +code
}

/// Marks an issue closed through the SCO data API, which the web application's role may use.
/// CloseIssue above also ends the SCO workflow, which needs privileges the public web role does not have.
ClassMethod MarkClosed(uid As %String, note As %String) As %Integer
{
    quit ..UpdateIssue(uid,{"status":"closed","resolutionNote":(note),"resolutionType":"noLongerValid"})
}

/// The status of an issue ("" when it does not exist).
ClassMethod StatusOf(uid As %String) As %String
{
    &sql(SELECT status INTO :status FROM SC_Data.Issue WHERE uid = :uid)
    quit $get(status)
}

/// The note an issue was closed with ("" when it has none).
ClassMethod ResolutionOf(uid As %String) As %String
{
    &sql(SELECT resolutionNote INTO :note FROM SC_Data.Issue WHERE uid = :uid)
    quit $get(note)
}

/// True when an issue with this uid exists.
ClassMethod Exists(uid As %String) As %Boolean
{
    &sql(SELECT COUNT(*) INTO :n FROM SC_Data.Issue WHERE uid = :uid)
    quit +$get(n)>0
}

/// The value (or the values per member of a dimension) of a SCO Business KPI, as a JSON object.
/// The SCO implementation writes debugging text to the current device, so the call is made against the null device.
ClassMethod KpiValue(name As %String, expandDimension As %String = "") As %DynamicObject
{
    new %response,%request
    do ..Context()
    if expandDimension'="" set %request.Data("expandDimension",1)=expandDimension
    set home=$io
    set null="/dev/null"
    open null:"WNS":0
    use null
    set result=""
    set definition=""
    try {
        set result=##class(SC.Core.API.KPI.KpiApiImpl).GetKpiValue(name)
        set definition=##class(SC.Core.API.KPI.KpiApiImpl).GetKpiDefinition(name)
    } catch ex {
        set failure=ex.DisplayString()
    }
    use home
    close null
    if $get(failure)'="" quit {"kpiName":(name),"error":"unavailable","message":(failure)}
    if '$isobject(result) quit {"kpiName":(name),"error":"unavailable"}
    if $isobject(definition) {
        set result.label=definition.label
        set result.description=definition.description
        set result.watchingThreshold=definition.watchingThreshold
        set result.warningThreshold=definition.warningThreshold
    }
    quit result
}

}
