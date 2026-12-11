/// SQL views with friendly column names, for external reporting tools such as Apache Superset.
Class RushDesk.Install.Views
{

ClassMethod Run() As %Status
{
    set st=$$$OK
    set defs=..Definitions()
    set iter=defs.%GetIterator()
    while iter.%GetNext(,.def) {
        set drop=##class(%SQL.Statement).%ExecDirect(,"DROP VIEW IF EXISTS RushDesk_BI."_def.name)
        set create=##class(%SQL.Statement).%ExecDirect(,"CREATE VIEW RushDesk_BI."_def.name_" AS "_def.sql)
        if create.%SQLCODE<0 set st=$$$ERROR($$$GeneralError,"View "_def.name_": "_create.%Message) quit
    }
    quit st
}

ClassMethod Definitions() As %DynamicArray
{
    set a=[]
    do a.%Push({"name":"SupplierDeliveries","sql":"SELECT SupplierName AS supplier, SupplierType AS tier, ShipmentId AS shipment, PurchaseOrderId AS purchase_order, DaysLate AS days_late, OnTime AS on_time, Outcome AS outcome, OrderValue AS order_value, CarrierName AS carrier, TransportMode AS mode, TO_CHAR(RequestedDate,'YYYY-MM-DD') AS requested, TO_CHAR(DeliveredDate,'YYYY-MM-DD') AS delivered FROM RushDesk_Data.DeliveryFact"})
    do a.%Push({"name":"SupplierContacts","sql":"SELECT s.name AS supplier, c.contactName AS contact, c.contactRole AS contact_role, c.phone AS phone, c.email AS email FROM SC_Data.SupplierContact c JOIN SC_Data.Supplier s ON s.uid = c.supplierId"})
    do a.%Push({"name":"InventoryLots","sql":"SELECT p.name AS product, p.productFamily AS family, i.quantity AS quantity, i.expirationDate AS expires, z.name AS zone FROM SC_Data.ProductInventory i JOIN SC_Data.Product p ON p.uid = i.productId LEFT JOIN SC_Data.LotPlacement lp ON lp.inventoryId = i.uid LEFT JOIN SC_Data.WarehouseZone z ON z.uid = lp.zoneId"})
    quit a
}

}
