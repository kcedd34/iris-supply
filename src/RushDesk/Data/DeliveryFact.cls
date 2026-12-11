/// One delivered supply shipment compared with the purchase order it fulfils. Source of the supplier cube.
Class RushDesk.Data.DeliveryFact Extends %Persistent
{

Parameter SQLTABLENAME = "DeliveryFact";

Property ShipmentId As %String(COLLATION = "EXACT", MAXLEN = 60) [ Required ];

Property PurchaseOrderId As %String(COLLATION = "EXACT", MAXLEN = 60);

Property SupplierId As %String(COLLATION = "EXACT", MAXLEN = 30);

Property SupplierName As %String(COLLATION = "EXACT", MAXLEN = 100);

Property SupplierType As %String(COLLATION = "EXACT", MAXLEN = 30);

Property CarrierName As %String(COLLATION = "EXACT", MAXLEN = 60);

Property TransportMode As %String(COLLATION = "EXACT", MAXLEN = 30);

Property PlacedDate As %Date;

Property RequestedDate As %Date;

Property CommittedDate As %Date;

Property DeliveredDate As %Date;

/// Calendar days between the requested delivery date and the day the goods arrived. Zero when on time or early.
Property DaysLate As %Integer;

/// 1 when the goods arrived on or before the requested date (plus the configured tolerance).
Property OnTime As %Integer;

/// 1 when the goods arrived after the date the supplier itself committed to.
Property LateVsCommitment As %Integer;

/// Days from order placement to arrival.
Property LeadTimeDays As %Integer;

/// Days between order placement and the requested date: the lead time the buyer asked for.
Property PromisedLeadDays As %Integer;

Property OrderValue As %Numeric(SCALE = 2);

Property Outcome As %String(COLLATION = "EXACT", MAXLEN = 20);

Property RequestedMonth As %String(COLLATION = "EXACT", MAXLEN = 10);

Index ShipmentIdx On ShipmentId [ IdKey, Unique ];

Index SupplierIdx On SupplierId;

}
