/// Analytics cube over the hourly humidity readings of the warehouse location.
Class RushDesk.Cube.Humidity Extends %DeepSee.CubeDefinition [ DependsOn = SC.Data.WarehouseHumidity ]
{

XData Cube [ XMLNamespace = "http://www.intersystems.com/deepsee" ]
{
<cube name="WarehouseHumidityCube" displayName="Warehouse Humidity" description="Hourly relative humidity at the warehouse, observed and forecast" sourceClass="SC.Data.WarehouseHumidity" countMeasureName="Hours" countMeasureCaption="Hours" bucketSize="8" bitmapChunkInMemory="false" precompute="0" disabled="false" abstract="false" defaultListing="HumidityListing">
  <dimension name="Reading" displayName="Reading" disabled="false" hasAll="true" allCaption="All hours" type="data" hidden="false" showHierarchies="default">
    <hierarchy name="H1" disabled="false" hidden="false">
      <level name="Kind" displayName="Observed or forecast" disabled="false" sourceExpression="$select(%source.isForecast=1:&quot;Forecast&quot;,1:&quot;Observed&quot;)" list="false" useDisplayValue="true" useAsFilter="true" hidden="false"></level>
    </hierarchy>
  </dimension>
  <dimension name="Band" displayName="Humidity band" disabled="false" hasAll="true" allCaption="All bands" type="data" hidden="false" showHierarchies="default">
    <hierarchy name="H1" disabled="false" hidden="false">
      <level name="Band" displayName="Band" disabled="false" sourceProperty="relativeHumidity" rangeExpression="(,70):Normal;[70,80):Elevated;[80,90):High;[90,):Critical;" list="false" useDisplayValue="true" useAsFilter="true" hidden="false"></level>
    </hierarchy>
  </dimension>
  <dimension name="Time" displayName="Time" disabled="false" hasAll="true" allCaption="All time" sourceProperty="observedAt" type="time" calendar="gregorian" hidden="false" showHierarchies="default">
    <hierarchy name="H1" disabled="false" hidden="false">
      <level name="Month" displayName="Month" disabled="false" timeFunction="MonthYear" list="false" useDisplayValue="true" useAsFilter="true" hidden="false"></level>
      <level name="Day" displayName="Day" disabled="false" timeFunction="DayMonthYear" list="false" useDisplayValue="true" useAsFilter="true" hidden="false"></level>
    </hierarchy>
  </dimension>
  <measure name="AvgHumidity" displayName="Average humidity" disabled="false" sourceProperty="relativeHumidity" aggregate="AVG" type="number" hidden="false" searchable="false"></measure>
  <measure name="PeakHumidity" displayName="Peak humidity" disabled="false" sourceProperty="relativeHumidity" aggregate="MAX" type="number" hidden="false" searchable="false"></measure>
  <measure name="DampHours" displayName="Damp hours" disabled="false" sourceExpression="$select(%source.relativeHumidity&gt;=##class(RushDesk.Config).Get(&quot;humidityHigh&quot;):1,1:0)" aggregate="SUM" type="integer" hidden="false" searchable="false"></measure>
  <listing name="HumidityListing" displayName="Readings" disabled="false" listingType="table" fieldList="observedAt,relativeHumidity,temperatureC,isForecast,readingSource"></listing>
</cube>
}

ClassMethod Build() As %Status
{
    quit ##class(%DeepSee.Utils).%BuildCube("WarehouseHumidityCube",0,0)
}

}
