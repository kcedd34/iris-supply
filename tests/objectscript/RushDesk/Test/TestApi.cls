Class RushDesk.Test.TestApi Extends RushDesk.Test.Base
{

Method TestHealth()
{
    set body=..Get("/v1/health",.status)
    do $$$AssertEquals(status,200,"200")
    do $$$AssertEquals(body.status,"ok","ok")
}

Method TestNextLotReturnsTheOldestShippableLot()
{
    set body=..Get("/v1/items/PART003/next-lot",.status)
    do $$$AssertEquals(status,200,"200")
    do $$$AssertEquals(body.lot.lotLabel,"LOT-111F92EF","the first lot with three weeks left")
    do $$$AssertEquals(body.skipped.tooSoon,5,"five lots are inside the three-week window")
    do $$$AssertEquals(body.shippableFrom,"2027-01-01 09:00:00","21 days after the snapshot")
}

Method TestNextLotHonoursAsOf()
{
    set body=..Get("/v1/items/PART003/next-lot?asOf=2026-12-26",.status)
    do $$$AssertEquals(status,200,"200")
    do $$$AssertEquals(body.lot.lotLabel,"LOT-600DB225","a later date skips one more lot")
}

Method TestNextLotHonoursMinDays()
{
    set body=..Get("/v1/items/PART003/next-lot?minDays=0",.status)
    do $$$AssertEquals(body.lot.lotLabel,"LOT-D9ABE5F0","with no window the earliest unexpired lot is returned")
}

Method TestUnknownItemIs404()
{
    set body=..Get("/v1/items/NOPE/next-lot",.status)
    do $$$AssertEquals(status,404,"404")
    do $$$AssertEquals(body.error,"item_not_found","error code")
}

Method TestNoEligibleLotIs404WithAReason()
{
    set body=..Get("/v1/items/PART003/next-lot?asOf=2028-06-01",.status)
    do $$$AssertEquals(status,404,"404")
    do $$$AssertEquals(body.error,"no_eligible_lot","error code")
    do $$$AssertTrue(body.skipped.expired>0,"expired lots are counted")
}

Method TestBadAsOfIs400()
{
    set body=..Get("/v1/items/PART003/next-lot?asOf=tomorrow",.status)
    do $$$AssertEquals(status,400,"400")
    do $$$AssertEquals(body.error,"bad_request","error code")
}

Method TestSuppliersAreSortedWorstFirst()
{
    set body=..Get("/v1/suppliers",.status)
    do $$$AssertEquals(status,200,"200")
    do $$$AssertEquals(body.suppliers.%Get(0).name,"Prairie Crunch Snacks","the least reliable first")
    do $$$AssertEquals(body.suppliers.%Get(0).status,"poor","flagged")
    do $$$AssertEquals(body.suppliers.%Size(),6,"six suppliers")
}

Method TestBriefHasTheToDoList()
{
    set body=..Get("/v1/brief",.status)
    do $$$AssertEquals(status,200,"200")
    do $$$AssertTrue(body.actions.%Size()>0,"actions")
    do $$$AssertEquals(body.actions.%Get(0).priority,1,"the most urgent first")
    do $$$AssertEquals(body.sales.open,520,"520 open store orders")
}

Method TestHumidityHasSeriesAndSpells()
{
    set body=..Get("/v1/humidity",.status)
    do $$$AssertEquals(status,200,"200")
    do $$$AssertTrue(body.series.%Size()>100,"hourly series")
    do $$$AssertTrue(body.zones.%Size()=6,"six zones")
    do $$$AssertEquals(body.feed.status,"ok","the stored readings reach the snapshot")
}

Method TestKpisEndpoint()
{
    set body=..Get("/v1/kpis",.status)
    do $$$AssertEquals(status,200,"200")
    do $$$AssertEquals(body.kpis.%Get(1).values.%Get(0).value,83,"the SCO KPI value")
}

Method TestOpenApiDescribesTheRoutes()
{
    set body=..Get("/v1/openapi",.status)
    do $$$AssertEquals(status,200,"200")
    do $$$AssertEquals(body.openapi,"3.0.3","OpenAPI 3")
    do $$$AssertTrue(body.paths.%IsDefined("/v1/items/{id}/next-lot"),"the next-lot route is described")
}

Method TestReadRoutesRefusePost()
{
    do ..Request("POST","/api/rushdesk/v1/suppliers",.status,.body)
    do $$$AssertTrue(status>=400,"POST is refused on a read route")
}

Method TestPickListAndExpiring()
{
    set body=..Get("/v1/baskets/PROD002/pick?qty=10",.status)
    do $$$AssertEquals(status,200,"200")
    do $$$AssertTrue(body.complete,"ten baskets can be packed")
    set body=..Get("/v1/lots/expiring",.status)
    do $$$AssertEquals(body.expiredUnits,5091,"expired units")
}

}
