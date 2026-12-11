Include Ensemble

/// Fetches the weather (live, or from the recorded series when the network is not available),
/// stores it as SCO data and raises the humidity issues.
Class RushDesk.Integration.WeatherProcess Extends Ens.BusinessProcess
{

Method OnRequest(pRequest As RushDesk.Integration.Request, Output pResponse As Ens.StringResponse) As %Status
{
    set mode=##class(RushDesk.Config).Get("weatherMode")
    set asOf=##class(RushDesk.Config).AsOf(pRequest.AsOf)
    set fetch=##class(RushDesk.Integration.Request).%New()
    set fetch.AsOf=asOf
    set status=$$$OK
    set used=""
    if mode'="replay" {
        set status=..SendRequestSync("RushDesk.OpenMeteoOperation",fetch,.fetched)
        set used="open-meteo"
        if $$$ISERR(status) {
            if mode="live" quit status
            $$$LOGWARNING("Live weather failed ("_$system.Status.GetOneLineErrorText(status)_"); using the recorded series.")
            set status=$$$OK
            set used=""
        }
    }
    if used="" {
        set status=..SendRequestSync("RushDesk.ReplayOperation",fetch,.fetched)
        if $$$ISERR(status) quit status
    }
    set status=..SendRequestSync("RushDesk.HumidityStoreOperation",fetched,.pResponse)
    quit status
}

Storage Default
{
<Type>%Storage.Persistent</Type>
}

}
