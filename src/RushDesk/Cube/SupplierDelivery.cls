/// Analytics cube over the delivered supply shipments: how often, and by how much, each supplier misses the requested date.
Class RushDesk.Cube.SupplierDelivery Extends %DeepSee.CubeDefinition [ DependsOn = RushDesk.Data.DeliveryFact ]
{

Parameter DOMAIN;

XData Cube [ XMLNamespace = "http://www.intersystems.com/deepsee" ]
{
<cube name="SupplierDeliveryCube" displayName="Supplier Delivery" description="Delivered supply shipments compared with the purchase order's requested delivery date" owner="" sourceClass="RushDesk.Data.DeliveryFact" countMeasureName="Deliveries" countMeasureCaption="Deliveries" bucketSize="8" bitmapChunkInMemory="false" precompute="0" disabled="false" abstract="false" defaultListing="DeliveryListing">
  <dimension name="Supplier" displayName="Supplier" disabled="false" hasAll="true" allCaption="All suppliers" allDisplayName="All suppliers" type="data" hidden="false" showHierarchies="default">
    <hierarchy name="H1" disabled="false" hidden="false">
      <level name="Name" displayName="Supplier" disabled="false" sourceProperty="SupplierName" list="false" useDisplayValue="true" useAsFilter="true" hidden="false"></level>
    </hierarchy>
  </dimension>
  <dimension name="SupplierType" displayName="Supplier tier" disabled="false" hasAll="true" allCaption="All tiers" type="data" hidden="false" showHierarchies="default">
    <hierarchy name="H1" disabled="false" hidden="false">
      <level name="Tier" displayName="Tier" disabled="false" sourceProperty="SupplierType" list="false" useDisplayValue="true" useAsFilter="true" hidden="false"></level>
    </hierarchy>
  </dimension>
  <dimension name="Outcome" displayName="Outcome" disabled="false" hasAll="true" allCaption="All deliveries" type="data" hidden="false" showHierarchies="default">
    <hierarchy name="H1" disabled="false" hidden="false">
      <level name="Result" displayName="Result" disabled="false" sourceProperty="Outcome" list="false" useDisplayValue="true" useAsFilter="true" hidden="false"></level>
    </hierarchy>
  </dimension>
  <dimension name="Carrier" displayName="Carrier" disabled="false" hasAll="true" allCaption="All carriers" type="data" hidden="false" showHierarchies="default">
    <hierarchy name="H1" disabled="false" hidden="false">
      <level name="Name" displayName="Carrier" disabled="false" sourceProperty="CarrierName" list="false" useDisplayValue="true" useAsFilter="true" hidden="false"></level>
    </hierarchy>
  </dimension>
  <dimension name="TransportMode" displayName="Transport mode" disabled="false" hasAll="true" allCaption="All modes" type="data" hidden="false" showHierarchies="default">
    <hierarchy name="H1" disabled="false" hidden="false">
      <level name="Mode" displayName="Mode" disabled="false" sourceProperty="TransportMode" nullReplacement="Unknown" list="false" useDisplayValue="true" useAsFilter="true" hidden="false"></level>
    </hierarchy>
  </dimension>
  <dimension name="RequestedDate" displayName="Requested delivery" disabled="false" hasAll="true" allCaption="All dates" sourceProperty="RequestedDate" type="time" calendar="gregorian" hidden="false" showHierarchies="default">
    <hierarchy name="H1" disabled="false" hidden="false">
      <level name="Month" displayName="Month" disabled="false" timeFunction="MonthYear" list="false" useDisplayValue="true" useAsFilter="true" hidden="false"></level>
      <level name="Week" displayName="Week" disabled="false" timeFunction="WeekYear" list="false" useDisplayValue="true" useAsFilter="true" hidden="false"></level>
    </hierarchy>
  </dimension>
  <measure name="OnTimeCount" displayName="On time deliveries" disabled="false" sourceProperty="OnTime" aggregate="SUM" type="integer" hidden="false" searchable="false"></measure>
  <measure name="LateCount" displayName="Late deliveries" disabled="false" sourceExpression="1-%source.OnTime" aggregate="SUM" type="integer" hidden="false" searchable="false"></measure>
  <measure name="DaysLate" displayName="Average days late" disabled="false" sourceProperty="DaysLate" aggregate="AVG" type="number" hidden="false" searchable="false"></measure>
  <measure name="LeadTime" displayName="Average lead time (days)" disabled="false" sourceProperty="LeadTimeDays" aggregate="AVG" type="number" hidden="false" searchable="false"></measure>
  <measure name="BrokenCommitments" displayName="Missed supplier commitment" disabled="false" sourceProperty="LateVsCommitment" aggregate="SUM" type="integer" hidden="false" searchable="false"></measure>
  <measure name="OrderValue" displayName="Order value" disabled="false" sourceProperty="OrderValue" aggregate="SUM" type="number" hidden="false" searchable="false"></measure>
  <listing name="DeliveryListing" displayName="Deliveries" disabled="false" listingType="table" fieldList="ShipmentId,PurchaseOrderId,SupplierName,RequestedDate,DeliveredDate,DaysLate,Outcome"></listing>
</cube>
}

/// Builds the cube's facts. Safe to call repeatedly.
ClassMethod Build() As %Status
{
    set st=##class(%DeepSee.Utils).%BuildCube("SupplierDeliveryCube",0,0)
    quit st
}

}
