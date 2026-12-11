/// Creates the role and the two web applications: the REST API and the static user interface.
Class RushDesk.Install.WebApp
{

Parameter ROLE = "RushDesk_Runtime";

Parameter API = "/api/rushdesk";

Parameter UI = "/rushdesk";

ClassMethod Run(uiDirectory As %String = "") As %Status
{
    if uiDirectory="" set uiDirectory=##class(RushDesk.Config).Home()_"/ui"
    new $namespace
    set $namespace="%SYS"
    set st=..EnsureRole()
    if $$$ISERR(st) quit st
    set st=..EnsureApi()
    if $$$ISERR(st) quit st
    quit ..EnsureUi(uiDirectory)
}

/// The role the web applications run as. It reads and writes the SC database and nothing else.
ClassMethod EnsureRole() As %Status
{
    if ##class(Security.Roles).Exists(..#ROLE) quit $$$OK
    quit ##class(Security.Roles).Create(..#ROLE,"RushDesk web application runtime","%DB_SC:RW,%DB_IRISSYS:R,%DB_IRISLIB:R,%DB_ENSLIB:R,%Ens_Code:U")
}

ClassMethod EnsureApi() As %Status
{
    set name=..#API
    kill props
    if ##class(Security.Applications).Exists(name) {
        set st=##class(Security.Applications).Get(name,.props)
    }
    set props("NameSpace")="SC"
    set props("DispatchClass")="RushDesk.API.Router"
    set props("AutheEnabled")=64
    set props("MatchRoles")=":"_..#ROLE
    set props("Enabled")=1
    set props("Description")="RushDesk REST API"
    set props("Recurse")=1
    // Stateless: a session per visitor would use one licence unit each for fifteen minutes.
    set props("UseCookies")=0
    set props("Timeout")=60
    set props("CookiePath")=name_"/"
    set props("CSPZENEnabled")=1
    if ##class(Security.Applications).Exists(name) quit ##class(Security.Applications).Modify(name,.props)
    quit ##class(Security.Applications).Create(name,.props)
}

ClassMethod EnsureUi(directory As %String) As %Status
{
    set name=..#UI
    kill props
    set props("NameSpace")="SC"
    set props("Path")=directory
    set props("ServeFiles")=1
    set props("AutheEnabled")=64
    set props("Enabled")=1
    set props("Description")="RushDesk web interface"
    set props("Recurse")=1
    set props("UseCookies")=0
    set props("Timeout")=60
    set props("CookiePath")=name_"/"
    set props("MatchRoles")=":%DB_%DEFAULT"
    if ##class(Security.Applications).Exists(name) quit ##class(Security.Applications).Modify(name,.props)
    quit ##class(Security.Applications).Create(name,.props)
}

}
