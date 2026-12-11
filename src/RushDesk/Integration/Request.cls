/// What travels between the weather service, process and operations.
Class RushDesk.Integration.Request Extends Ens.Request
{

/// The moment the evaluation is for (database timestamp). Empty means the configured clock.
Property AsOf As %String;

/// Where the payload came from: open-meteo or replay. Empty on the first hop.
Property Source As %String(MAXLEN = 30);

/// The weather payload, as received.
Property Payload As %Stream.GlobalCharacter;

Storage Default
{
<Data name="RequestDefaultData">
<Subscript>"Request"</Subscript>
<Value name="1">
<Value>AsOf</Value>
</Value>
<Value name="2">
<Value>Source</Value>
</Value>
<Value name="3">
<Value>Payload</Value>
</Value>
</Data>
<DefaultData>RequestDefaultData</DefaultData>
<Type>%Storage.Persistent</Type>
}

}
