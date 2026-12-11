/// Stores the readings as WarehouseHumidity records, rebuilds the humidity cube and raises the SCO issues.
Class RushDesk.Integration.HumidityStoreOperation Extends Ens.BusinessOperation
{

Method Store(pRequest As RushDesk.Integration.Request, Output pResponse As Ens.StringResponse) As %Status
{
    set asOf=##class(RushDesk.Config).AsOf(pRequest.AsOf)
    set payload=pRequest.Payload.Read($$$MaxLocalLength)
    set readings=..Normalize(pRequest.Source,payload,asOf)
    set location=##class(RushDesk.Config).Get("warehouse")
    set stored=##class(RushDesk.Humidity.Service).Ingest(readings,location)
    do ##class(RushDesk.Cube.Humidity).Build()
    set result=##class(RushDesk.Humidity.Service).Evaluate(asOf)
    set result.source=pRequest.Source
    set result.readings=stored
    set pResponse=##class(Ens.StringResponse).%New(result.%ToJSON())
    quit $$$OK
}

/// Open-Meteo answers with its own shape; the replay file is already a list of readings.
ClassMethod Normalize(source As %String, payload As %String, asOf As %String) As %DynamicArray [ Language = python ]
{
    import json
    import sys
    import iris
    sys.path.insert(0, iris.cls("RushDesk.Config").PythonPath())
    from rushdesk import weather
    rows = weather.parse_open_meteo(payload, asOf, source) if source == "open-meteo" else json.loads(payload)
    return iris.cls("%DynamicArray")._FromJSON(json.dumps(rows))
}

XData MessageMap
{
<MapItems>
  <MapItem MessageType="RushDesk.Integration.Request">
    <Method>Store</Method>
  </MapItem>
</MapItems>
}

}
