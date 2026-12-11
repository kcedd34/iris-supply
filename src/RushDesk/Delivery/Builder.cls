/// Recomputes the delivery fact table with Embedded Python and refreshes the supplier cube.
Class RushDesk.Delivery.Builder
{

/// Rebuilds RushDesk.Data.DeliveryFact from the SCO purchase orders and supply shipments.
/// Returns the number of deliveries compared.
ClassMethod Rebuild() As %Integer [ Language = python ]
{
    import sys
    import iris
    sys.path.insert(0, iris.cls("RushDesk.Config").PythonPath())
    from rushdesk import delivery
    tolerance = int(iris.cls("RushDesk.Config").Get("onTimeToleranceDays"))
    return delivery.rebuild(lambda sql, *args: iris.sql.exec(sql, *args), tolerance)
}

/// Rebuilds the facts and the cube in one call.
ClassMethod Run() As %Integer
{
    set count=..Rebuild()
    do ##class(RushDesk.Cube.SupplierDelivery).Build()
    quit count
}

}
