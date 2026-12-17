/// Sign-in through the REST API: who may read, who may change things, and what is public.
Class RushDesk.Test.TestAuth Extends RushDesk.Test.Base
{

Method Call(method As %String, path As %String, token As %String, body As %String = "", Output status As %Integer) As %DynamicAbstractObject
{
    set request=##class(%Net.HttpRequest).%New()
    set request.Server="localhost"
    set request.Port=$get(^RushDesk.Config("testPort"),52773)
    set request.Timeout=60
    if token'="" do request.SetHeader("Authorization","Bearer "_token)
    if body'="" {
        set request.ContentType="application/json"
        do request.EntityBody.Write(body)
    }
    set sc=$case(method,"POST":request.Post("/api/rushdesk"_path),:request.Get("/api/rushdesk"_path))
    do $$$AssertStatusOK(sc,method_" "_path_" completed")
    set status=request.HttpResponse.StatusCode
    set text=request.HttpResponse.Data.Read(1000000)
    quit $select(text="":"",1:{}.%FromJSON(text))
}

Method TestTheApiIsClosedWithoutAToken()
{
    set out=..Call("GET","/v1/brief","",,.status)
    do $$$AssertEquals(status,401,"no token is 401")
    do $$$AssertEquals(out.error,"unauthorized","error code")
    do ..Call("GET","/v1/brief","abc.def",,.status)
    do $$$AssertEquals(status,401,"a forged token is 401")
}

Method TestHealthTheDescriptionAndTheSignInSettingsArePublic()
{
    do ..Call("GET","/v1/health","",,.status)
    do $$$AssertEquals(status,200,"health")
    do ..Call("GET","/v1/openapi","",,.status)
    do $$$AssertEquals(status,200,"openapi")
    set out=..Call("GET","/v1/auth/config","",,.status)
    do $$$AssertEquals(status,200,"config")
    do $$$AssertTrue(out.enabled,"sign-in is on")
}

Method TestTheDemoManagerSignsInAndReads()
{
    set out=..Call("POST","/v1/auth/login","",{"username":"demo","password":"demo"}.%ToJSON(),.status)
    do $$$AssertEquals(status,200,"login")
    do $$$AssertEquals(out.user.role,"manager","role")
    set token=out.token
    do ..Call("GET","/v1/brief",token,,.status)
    do $$$AssertEquals(status,200,"the token opens the API")
    set me=..Call("GET","/v1/auth/me",token,,.status)
    do $$$AssertEquals(me.user.name,"demo","who am I")
}

Method TestAWrongPasswordIsRefused()
{
    set out=..Call("POST","/v1/auth/login","",{"username":"demo","password":"wrong"}.%ToJSON(),.status)
    do $$$AssertEquals(status,401,"401")
    do $$$AssertEquals(out.error,"invalid_credentials","error code")
    do ..Call("POST","/v1/auth/login","",{}.%ToJSON(),.status)
    do $$$AssertEquals(status,400,"missing fields are 400")
}

Method TestAViewerReadsButCannotChangeAnything()
{
    set token=..Token("guest","guest")
    do ..Call("GET","/v1/brief",token,,.status)
    do $$$AssertEquals(status,200,"a viewer reads")
    set out=..Call("POST","/v1/issues/NOPE/close",token,,.status)
    do $$$AssertEquals(status,403,"a viewer cannot close an issue")
    do $$$AssertEquals(out.error,"forbidden","error code")
    do ..Call("POST","/v1/humidity/refresh",token,,.status)
    do $$$AssertEquals(status,403,"a viewer cannot refresh the weather")
}

Method TestFiveWrongPasswordsLockOnlyThatAccount()
{
    do ##class(RushDesk.Install.Users).Set("locktest","right password","viewer")
    for i=1:1:5 do ..Call("POST","/v1/auth/login","",{"username":"locktest","password":"nope"}.%ToJSON(),.status)
    set out=..Call("POST","/v1/auth/login","",{"username":"locktest","password":"right password"}.%ToJSON(),.status)
    do $$$AssertEquals(status,429,"locked, even with the right password")
    do $$$AssertEquals(out.error,"too_many_attempts","error code")
    do ..Call("POST","/v1/auth/login","",{"username":"demo","password":"demo"}.%ToJSON(),.status)
    do $$$AssertEquals(status,200,"another account is not affected")
    kill ^RushDesk.Auth("user|locktest"),^RushDesk.Auth("fail|locktest")
}

Method TestSigningInIsDescribedInTheOpenApi()
{
    set spec=..Call("GET","/v1/openapi","",,.status)
    do $$$AssertTrue(spec.paths."/v1/auth/login"'="","login is described")
    do $$$AssertTrue(spec.components.securitySchemes.bearer'="","the bearer scheme is described")
}

}
