/// Calls the Open-Meteo forecast API for the warehouse coordinates.
Class RushDesk.Integration.OpenMeteoOperation Extends Ens.BusinessOperation
{

Parameter ADAPTER = "EnsLib.HTTP.OutboundAdapter";

Property Adapter As EnsLib.HTTP.OutboundAdapter;

Parameter INVOCATION = "Queue";

Method Fetch(pRequest As RushDesk.Integration.Request, Output pResponse As RushDesk.Integration.Request) As %Status
{
    set lat=##class(RushDesk.Config).Get("weatherLat")
    set lon=##class(RushDesk.Config).Get("weatherLon")
    set path=..PathFor(lat,lon)
    set status=..Adapter.GetURL(path,.http)
    if $$$ISERR(status) quit status
    if '$isobject(http) quit $$$ERROR($$$GeneralError,"No response from the weather service")
    if http.StatusCode'=200 quit $$$ERROR($$$GeneralError,"Weather service answered HTTP "_http.StatusCode)
    set pResponse=##class(RushDesk.Integration.Request).%New()
    set pResponse.AsOf=pRequest.AsOf
    set pResponse.Source="open-meteo"
    do pResponse.Payload.CopyFrom(http.Data)
    quit $$$OK
}

ClassMethod PathFor(lat As %String, lon As %String) As %String [ Language = python ]
{
    import sys
    import iris
    sys.path.insert(0, iris.cls("RushDesk.Config").PythonPath())
    from rushdesk import weather
    return weather.open_meteo_path(float(lat), float(lon))
}

XData MessageMap
{
<MapItems>
  <MapItem MessageType="RushDesk.Integration.Request">
    <Method>Fetch</Method>
  </MapItem>
</MapItems>
}

}
