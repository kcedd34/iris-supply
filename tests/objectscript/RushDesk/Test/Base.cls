/// Shared helpers for the ObjectScript tests. They run against an installed RushDesk in the SC namespace.
Class RushDesk.Test.Base Extends %UnitTest.TestCase
{

/// HTTP GET against the instance's own web server. Returns the response; body is JSON.
Method Request(method As %String, path As %String, Output status As %Integer, Output body As %DynamicAbstractObject)
{
    set request=##class(%Net.HttpRequest).%New()
    set request.Server="localhost"
    set request.Port=$get(^RushDesk.Config("testPort"),52773)
    set request.Timeout=60
    set sc=$case(method,"POST":request.Post(path),:request.Get(path))
    do $$$AssertStatusOK(sc,method_" "_path_" completed")
    set status=request.HttpResponse.StatusCode
    set text=request.HttpResponse.Data.Read(1000000)
    set body=$select(text="":"",1:{}.%FromJSON(text))
}

Method Get(path As %String, Output status As %Integer) As %DynamicAbstractObject
{
    do ..Request("GET","/api/rushdesk"_path,.status,.body)
    quit body
}

/// Removes issues this test class raised.
Method DropHumidityIssues()
{
    set rs=##class(%SQL.Statement).%ExecDirect(,"SELECT uid FROM SC_Data.Issue WHERE source = 'RushDesk Humidity'")
    while rs.%Next() { do ##class(RushDesk.Util.Sco).DeleteIssue(rs.%Get("uid")) }
}

}
