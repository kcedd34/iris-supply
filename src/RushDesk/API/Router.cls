/// REST API of the application, served under /api/rushdesk.
/// Every route is read-only except the weather refresh. The interactive spec is at /api/rushdesk/v1/openapi.
Class RushDesk.API.Router Extends %CSP.REST
{

Parameter CONTENTTYPE = "application/json";

Parameter CHARSET = "UTF-8";

Parameter HandleCorsRequest = 1;

Parameter VERSION = "1.0.0";

XData UrlMap [ XMLNamespace = "http://www.intersystems.com/urlmap" ]
{
<Routes>
  <Route Url="/v1/health" Method="GET" Call="Health"/>
  <Route Url="/v1/meta" Method="GET" Call="Meta"/>
  <Route Url="/v1/openapi" Method="GET" Call="OpenApi"/>
  <Route Url="/v1/brief" Method="GET" Call="Brief"/>
  <Route Url="/v1/suppliers" Method="GET" Call="Suppliers"/>
  <Route Url="/v1/suppliers/:id" Method="GET" Call="Supplier"/>
  <Route Url="/v1/items" Method="GET" Call="Items"/>
  <Route Url="/v1/items/:id/next-lot" Method="GET" Call="NextLot"/>
  <Route Url="/v1/items/:id/lots" Method="GET" Call="ItemLots"/>
  <Route Url="/v1/lots/expiring" Method="GET" Call="Expiring"/>
  <Route Url="/v1/baskets/:id/pick" Method="GET" Call="Pick"/>
  <Route Url="/v1/orders" Method="GET" Call="Orders"/>
  <Route Url="/v1/revenue" Method="GET" Call="Revenue"/>
  <Route Url="/v1/humidity" Method="GET" Call="Humidity"/>
  <Route Url="/v1/humidity/refresh" Method="POST" Call="Refresh"/>
  <Route Url="/v1/issues" Method="GET" Call="Issues"/>
  <Route Url="/v1/kpis" Method="GET" Call="Kpis"/>
</Routes>
}

ClassMethod Health() As %Status
{
    set body={"status":"ok","version":(..#VERSION),"production":(##class(Ens.Director).IsProductionRunning()),
              "facts":(##class(%DeepSee.Utils).%GetCubeFactCount("SupplierDeliveryCube"))}
    write body.%ToJSON()
    quit $$$OK
}

ClassMethod Meta() As %Status
{
    quit ..Answer("meta")
}

ClassMethod Brief() As %Status
{
    quit ..Answer("brief",{"minDays":(..Param("minDays"))})
}

ClassMethod Suppliers() As %Status
{
    quit ..Answer("suppliers")
}

ClassMethod Supplier(id As %String) As %Status
{
    quit ..Answer("supplier",{"id":(id)})
}

ClassMethod Items() As %Status
{
    quit ..Answer("items",{"q":(..Param("q"))})
}

ClassMethod NextLot(id As %String) As %Status
{
    quit ..Answer("next-lot",{"id":(id),"minDays":(..Param("minDays")),"withRisk":(..Param("risk")'="false")})
}

ClassMethod ItemLots(id As %String) As %Status
{
    quit ..Answer("item-lots",{"id":(id),"minDays":(..Param("minDays")),"withRisk":(..Param("risk")'="false")})
}

ClassMethod Expiring() As %Status
{
    quit ..Answer("expiring",{"withinDays":(..Param("withinDays"))})
}

ClassMethod Pick(id As %String) As %Status
{
    quit ..Answer("pick",{"id":(id),"qty":(..Param("qty")),"minDays":(..Param("minDays"))})
}

ClassMethod Orders() As %Status
{
    quit ..Answer("orders")
}

ClassMethod Revenue() As %Status
{
    quit ..Answer("revenue")
}

ClassMethod Humidity() As %Status
{
    quit ..Answer("humidity")
}

ClassMethod Issues() As %Status
{
    quit ..Answer("issues")
}

/// Pulls the weather again through the Interoperability production and raises the humidity issues.
ClassMethod Refresh() As %Status
{
    set asOf=..Param("asOf")
    if asOf'="",##class(RushDesk.Config).Normalize(asOf)="" quit ..Fail(400,"bad_request","asOf must look like 2026-12-14 or 2026-12-14 08:00:00")
    set result=##class(RushDesk.Humidity.Service).Refresh(asOf)
    write result.%ToJSON()
    quit $$$OK
}

/// The SCO Business KPI values behind the supplier and humidity screens.
ClassMethod Kpis() As %Status
{
    set out=[]
    do out.%Push(##class(RushDesk.Util.Sco).KpiValue("RushDeskSupplierOnTime","supplier"))
    do out.%Push(##class(RushDesk.Util.Sco).KpiValue("RushDeskSupplierOnTime",""))
    do out.%Push(##class(RushDesk.Util.Sco).KpiValue("RushDeskDampHoursAhead",""))
    write {"kpis":(out)}.%ToJSON()
    quit $$$OK
}

ClassMethod OpenApi() As %Status
{
    set stream=##class(%Dictionary.CompiledXData).%OpenId($classname()_"||Spec").Data
    do stream.Rewind()
    while 'stream.AtEnd { write stream.Read(32000) }
    quit $$$OK
}

/// A query parameter, or "" when absent.
ClassMethod Param(name As %String) As %String [ Private ]
{
    quit $get(%request.Data(name,1))
}

/// Validates asOf, runs the named query and writes its JSON with a status that matches the answer.
ClassMethod Answer(name As %String, params As %DynamicObject = {{}}) As %Status [ Private ]
{
    set asOf=..Param("asOf")
    if asOf'="",##class(RushDesk.Config).Normalize(asOf)="" quit ..Fail(400,"bad_request","asOf must look like 2026-12-14 or 2026-12-14 08:00:00")
    set json=##class(RushDesk.API.Service).Call(name,params.%ToJSON(),asOf)
    set body={}.%FromJSON(json)
    set error=body.error
    if error'="" set %response.Status=..StatusFor(error)
    write json
    quit $$$OK
}

ClassMethod StatusFor(error As %String) As %String [ Private ]
{
    quit $case(error,
        "item_not_found":"404 Not Found",
        "supplier_not_found":"404 Not Found",
        "no_eligible_lot":"404 Not Found",
        "no_bill_of_materials":"404 Not Found",
        "bad_request":"400 Bad Request",
        :"500 Internal Server Error")
}

ClassMethod Fail(status As %Integer, code As %String, message As %String) As %Status [ Private ]
{
    set %response.Status=status_" "_$case(status,400:"Bad Request",404:"Not Found",:"Error")
    write {"error":(code),"message":(message)}.%ToJSON()
    quit $$$OK
}

/// OpenAPI 3 description of the API.
XData Spec [ MimeType = application/json ]
{
{"openapi":"3.0.3","info":{"title":"RushDesk API","version":"1.0.0"},"paths":{}}
}

}
