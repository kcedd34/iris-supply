/// Adds the weather integration to the SCO production and prepares its TLS configuration.
Class RushDesk.Install.Production
{

Parameter PRODUCTION = "SC.Core.BP.SCDefaultProduction";

Parameter SSLCONFIG = "RushDeskWeather";

ClassMethod Run() As %Status
{
    set st=..EnsureSSL(..CleanBundle())
    if $$$ISERR(st) quit st
    set st=..AddItem("RushDesk.WeatherService","RushDesk.Integration.WeatherService",1,
        $lb($lb("CallInterval","3600","Adapter")))
    if $$$ISERR(st) quit st
    set st=..AddItem("RushDesk.WeatherProcess","RushDesk.Integration.WeatherProcess",1)
    if $$$ISERR(st) quit st
    set st=..AddItem("RushDesk.OpenMeteoOperation","RushDesk.Integration.OpenMeteoOperation",1,
        $lb($lb("HTTPServer","api.open-meteo.com","Adapter"),$lb("HTTPPort","443","Adapter"),
            $lb("SSLConfig",..#SSLCONFIG,"Adapter"),$lb("ResponseTimeout","20","Adapter"),
            $lb("FailureTimeout","30","Host")))
    if $$$ISERR(st) quit st
    set st=..AddItem("RushDesk.ReplayOperation","RushDesk.Integration.ReplayOperation",1)
    if $$$ISERR(st) quit st
    set st=..AddItem("RushDesk.HumidityStoreOperation","RushDesk.Integration.HumidityStoreOperation",1)
    if $$$ISERR(st) quit st
    quit ..Apply()
}

/// A client TLS configuration that checks the server certificate against the system trust store.
ClassMethod EnsureSSL(bundle As %String = "/etc/ssl/certs/ca-certificates.crt") As %Status
{
    new $namespace
    set $namespace="%SYS"
    if ##class(Security.SSLConfigs).Exists(..#SSLCONFIG) do ##class(Security.SSLConfigs).Delete(..#SSLCONFIG)
    set props("Name")=..#SSLCONFIG
    set props("Type")=0
    set props("VerifyPeer")=1
    set props("CAFile")=bundle
    set props("Protocols")=24
    quit ##class(Security.SSLConfigs).Create(..#SSLCONFIG,.props)
}

/// Writes a CA bundle of the system's valid certificates under the application home. Falls back to the system bundle.
ClassMethod CleanBundle() As %String [ Language = python ]
{
    import os
    import sys
    import iris
    sys.path.insert(0, iris.cls("RushDesk.Config").PythonPath())
    from rushdesk import tls
    source = "/etc/ssl/certs/ca-certificates.crt"
    target = iris.cls("RushDesk.Config").Home() + "/ca-bundle.pem"
    try:
        os.makedirs(os.path.dirname(target), exist_ok=True)
        tls.clean(source, target)
        return target
    except Exception:
        return source
}

/// Adds a business host unless one with that name already exists. settings is a list of $lb(name,value,target).
ClassMethod AddItem(name As %String, class As %String, poolSize As %Integer = 1, settings As %List = "") As %Status
{
    set prod=##class(Ens.Config.Production).%OpenId(..#PRODUCTION)
    if prod="" quit $$$ERROR($$$GeneralError,"Production "_..#PRODUCTION_" not found")
    for i=1:1:prod.Items.Count() {
        if prod.Items.GetAt(i).Name=name return $$$OK
    }
    set item=##class(Ens.Config.Item).%New()
    set item.Name=name
    set item.ClassName=class
    set item.PoolSize=poolSize
    set item.Enabled=1
    set item.Foreground=0
    set item.Comment="RushDesk weather integration"
    for k=1:1:$listlength(settings) {
        set s=$listget(settings,k)
        set setting=##class(Ens.Config.Setting).%New()
        set setting.Name=$list(s,1)
        set setting.Value=$list(s,2)
        set setting.Target=$list(s,3)
        do item.Settings.Insert(setting)
    }
    do prod.Items.Insert(item)
    quit prod.%Save()
}

/// Applies the change to the running production without stopping it.
ClassMethod Apply() As %Status
{
    if ##class(Ens.Director).IsProductionRunning(..#PRODUCTION) {
        quit ##class(Ens.Director).UpdateProduction(10)
    }
    quit $$$OK
}

}
