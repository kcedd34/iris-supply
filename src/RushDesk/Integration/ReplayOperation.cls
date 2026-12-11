/// Reads the recorded hourly series shipped with the application. Used when the network is not available
/// and when the mode is set to replay, so the application can be evaluated offline.
Class RushDesk.Integration.ReplayOperation Extends Ens.BusinessOperation
{

Method Replay(pRequest As RushDesk.Integration.Request, Output pResponse As RushDesk.Integration.Request) As %Status
{
    set asOf=##class(RushDesk.Config).AsOf(pRequest.AsOf)
    set pResponse=##class(RushDesk.Integration.Request).%New()
    set pResponse.AsOf=asOf
    set pResponse.Source="replay"
    set readings=##class(RushDesk.Humidity.Service).ReplayReadings(asOf)
    do pResponse.Payload.Write(readings.%ToJSON())
    quit $$$OK
}

XData MessageMap
{
<MapItems>
  <MapItem MessageType="RushDesk.Integration.Request">
    <Method>Replay</Method>
  </MapItem>
</MapItems>
}

}
