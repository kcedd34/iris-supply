/// Starts a weather refresh on a schedule. The same entry point is used by the "Refresh" button of the application.
Class RushDesk.Integration.WeatherService Extends Ens.BusinessService
{

Parameter ADAPTER = "Ens.InboundAdapter";

/// Business host that receives the request.
Property TargetConfigName As Ens.DataType.ConfigName [ InitialExpression = "RushDesk.WeatherProcess" ];

Parameter SETTINGS = "TargetConfigName:Basic";

Method OnProcessInput(pInput As %RegisteredObject, Output pOutput As %RegisteredObject) As %Status
{
    set request=##class(RushDesk.Integration.Request).%New()
    set request.AsOf=$select($isobject(pInput)&&pInput.%IsA("Ens.StringRequest"):pInput.StringValue,1:"")
    quit ..SendRequestSync(..TargetConfigName,request,.pOutput)
}

}
