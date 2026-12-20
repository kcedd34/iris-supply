/// REST API of the application, served under /api/rushdesk.
/// Every route is read-only except the weather refresh and the three that track, close or reopen an issue. The interactive spec is at /api/rushdesk/v1/openapi.
Class RushDesk.API.Router Extends %CSP.REST
{

Parameter CONTENTTYPE = "application/json";

Parameter CHARSET = "UTF-8";

Parameter HandleCorsRequest = 1;

Parameter VERSION = "1.1.0";

/// The resolution note of an issue closed from the RushDesk screen. The humidity refresh leaves such issues closed.
Parameter DONENOTE = "Marked done in RushDesk";

XData UrlMap [ XMLNamespace = "http://www.intersystems.com/urlmap" ]
{
<Routes>
  <Route Url="/v1/health" Method="GET" Call="Health"/>
  <Route Url="/v1/auth/config" Method="GET" Call="AuthConfig"/>
  <Route Url="/v1/auth/login" Method="POST" Call="Login"/>
  <Route Url="/v1/auth/me" Method="GET" Call="Me"/>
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
  <Route Url="/v1/simulate/receipt" Method="GET" Call="SimulateReceipt"/>
  <Route Url="/v1/simulate/delay" Method="GET" Call="SimulateDelay"/>
  <Route Url="/v1/simulate/hold" Method="GET" Call="SimulateHold"/>
  <Route Url="/v1/simulate/trucks" Method="GET" Call="SimulateTrucks"/>
  <Route Url="/v1/simulate/promise" Method="GET" Call="SimulatePromise"/>
  <Route Url="/v1/purchasing/covered" Method="GET" Call="CoveredPurchases"/>
  <Route Url="/v1/activity" Method="GET" Call="Activity"/>
  <Route Url="/v1/shortage" Method="GET" Call="Shortage"/>
  <Route Url="/v1/actions/:id/track" Method="POST" Call="TrackAction"/>
  <Route Url="/v1/issues/:uid/close" Method="POST" Call="CloseIssue"/>
  <Route Url="/v1/issues/:uid/reopen" Method="POST" Call="ReopenIssue"/>
  <Route Url="/v1/production" Method="GET" Call="Production"/>
</Routes>
}

/// Every route except the public ones (health, the API description, the sign-in itself) needs a signed token, and routes that
/// change something need a manager. The rule lives in rushdesk/auth.py; ^RushDesk.Config("auth")="off" switches it off.
ClassMethod OnPreDispatch(pUrl As %String, pMethod As %String, ByRef pContinue As %Boolean) As %Status
{
    set %rushUser="open"
    if ##class(RushDesk.Config).Get("auth")="off" quit $$$OK
    set result={}.%FromJSON(##class(RushDesk.API.Service).Auth("check",{"authorization":(%request.GetCgiEnv("HTTP_AUTHORIZATION")),"method":(pMethod),"path":(pUrl)}.%ToJSON()))
    if result.status=200 {
        if $isobject(result.body.user) set %rushUser=result.body.user.name
        quit $$$OK
    }
    set pContinue=0
    do ..Reply(result)
    quit $$$OK
}

/// Writes a {"status","body"} answer of the sign-in service with its HTTP status.
ClassMethod Reply(result As %DynamicObject) As %Status [ Private ]
{
    set %response.Status=..StatusLine(result.status)
    if result.status=429 do %response.SetHeader("Retry-After",result.body.retryAfter)
    do %response.SetHeader("Cache-Control","no-store")
    write result.body.%ToJSON()
    quit $$$OK
}

ClassMethod StatusLine(code As %Integer) As %String [ Private ]
{
    quit code_" "_$case(code,200:"OK",400:"Bad Request",401:"Unauthorized",403:"Forbidden",429:"Too Many Requests",:"Error")
}

/// Whether sign-in is on, and the demo accounts to show on the sign-in screen. Public.
ClassMethod AuthConfig() As %Status
{
    quit ..Reply({}.%FromJSON(##class(RushDesk.API.Service).Auth("config")))
}

/// Exchanges a user name and password for a signed token.
ClassMethod Login() As %Status
{
    set text=$select($isobject(%request.Content):%request.Content.Read(10000),1:"")
    try { set body={}.%FromJSON($select(text="":"{}",1:text)) } catch { set body={} }
    quit ..Reply({}.%FromJSON(##class(RushDesk.API.Service).Auth("login",{"username":(body.username),"password":(body.password)}.%ToJSON())))
}

/// The user a token belongs to, or 401.
ClassMethod Me() As %Status
{
    quit ..Reply({}.%FromJSON(##class(RushDesk.API.Service).Auth("me",{"authorization":(%request.GetCgiEnv("HTTP_AUTHORIZATION"))}.%ToJSON())))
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

/// Covers the open orders with and without a hypothetical receipt of one item.
ClassMethod SimulateReceipt() As %Status
{
    quit ..Answer("simulate-receipt",{"item":(..Param("item")),"qty":(..Param("qty")),"arrives":(..Param("arrives")),"expires":(..Param("expires")),
        "minDays":(..Param("minDays")),"horizonDays":(..Param("horizonDays")),"inbound":(..Param("inbound"))})
}

/// What happens to the open orders if one lot is put on quality hold; without a lot, every lot of the item ranked.
ClassMethod SimulateHold() As %Status
{
    quit ..Answer("simulate-hold",{"item":(..Param("item")),"lot":(..Param("lot")),"minDays":(..Param("minDays")),
        "horizonDays":(..Param("horizonDays")),"inbound":(..Param("inbound"))})
}

/// The parts that keep order lines from shipping if the shipments on the road slip, and who could still deliver in time.
ClassMethod Shortage() As %Status
{
    quit ..Answer("shortage",{"slipDays":(..Param("slipDays")),"minDays":(..Param("minDays")),"horizonDays":(..Param("horizonDays"))})
}

/// How many days late the shipments on the road can run before orders that can ship on time no longer can.
ClassMethod SimulateDelay() As %Status
{
    quit ..Answer("simulate-delay",{"supplier":(..Param("supplier")),"minDays":(..Param("minDays")),"horizonDays":(..Param("horizonDays"))})
}

/// Error, warning and alert statistics of the production, by host and over time.
ClassMethod Production() As %Status
{
    set hours=+..Param("hours")
    write ##class(RushDesk.Production.Stats).Summary($select(hours:hours,1:168)).%ToJSON()
    quit $$$OK
}

/// Only the issues this application raises can be changed from the screen.
ClassMethod Ours(uid As %String) As %Boolean [ Private ]
{
    quit (uid?1"HUM-".E)||(uid?1"RD-".E)
}

/// Marks an issue done. It is closed in SCO with a note, so the SCO screens show the same.
ClassMethod CloseIssue(uid As %String) As %Status
{
    if '..Ours(uid) quit ..Fail(404,"issue_not_found","Only issues raised by RushDesk can be closed here.")
    set status=##class(RushDesk.Util.Sco).StatusOf(uid)
    if status="" quit ..Fail(404,"issue_not_found","No issue '"_uid_"'. Track the action first.")
    if status'="closed" {
        set before=..Snapshot()
        set code=##class(RushDesk.Util.Sco).MarkClosed(uid,..#DONENOTE)
        if code>299 quit ..Fail(500,"close_failed","SCO answered "_code_" when closing the issue.")
        do ..Log("done",uid,before)
    }
    write {"uid":(uid),"status":"closed"}.%ToJSON()
    quit $$$OK
}

/// Opens a closed issue again.
ClassMethod ReopenIssue(uid As %String) As %Status
{
    if '..Ours(uid) quit ..Fail(404,"issue_not_found","Only issues raised by RushDesk can be changed here.")
    set status=##class(RushDesk.Util.Sco).StatusOf(uid)
    if status="" quit ..Fail(404,"issue_not_found","No issue '"_uid_"'.")
    if status="closed" {
        set before=..Snapshot()
        set code=##class(RushDesk.Util.Sco).UpdateIssue(uid,{"status":"open"})
        if code>299 quit ..Fail(500,"reopen_failed","SCO did not reopen the issue.")
        do ..Log("reopened",uid,before)
    }
    write {"uid":(uid),"status":(##class(RushDesk.Util.Sco).StatusOf(uid))}.%ToJSON()
    quit $$$OK
}

/// Raises a SCO issue for an item of today's list, so it can be followed and closed there.
ClassMethod TrackAction(id As %String) As %Status
{
    set asOf=..Param("asOf")
    if asOf'="",##class(RushDesk.Config).Normalize(asOf)="" quit ..Fail(400,"bad_request","asOf must look like 2026-12-14 or 2026-12-14 08:00:00")
    set brief={}.%FromJSON(##class(RushDesk.API.Service).Call("brief","{}",asOf))
    set found=""
    set iter=brief.actions.%GetIterator()
    while iter.%GetNext(,.action) { if action.id=id set found=action quit }
    if found="" quit ..Fail(404,"action_not_found","No action '"_id_"' on the list at this moment.")
    set uid=found.issueUid
    set current=##class(RushDesk.Util.Sco).StatusOf(uid)
    if current="open" {
        write {"uid":(uid),"status":"open","created":false}.%ToJSON()
        quit $$$OK
    }
    if current'="" do ##class(RushDesk.Util.Sco).DeleteIssue(uid)
    set before=..Snapshot()
    set band=$case(found.priority,1:2,2:3,:4)
    set data={"value":(found.valueAtRisk),"route":(found.route),"detail":($extract(found.detail,1,300))}
    set body={"uid":(uid),"description":($extract(found.title,1,128)),"severity":(band),"urgency":(band),"status":"open",
              "issueData":(data.%ToJSON()),"triggerType":"externalEvent","impactedObjectType":"Location",
              "impactedObjectId":(##class(RushDesk.Config).Get("warehouse")),"source":"RushDesk Actions",
              "issueCategory":($case(found.kind,"call-supplier":"Supplier","short-basket":"Inventory","expired-stock":"Inventory","late-orders":"Orders","humidity":"Humidity",:"Operations")),
              "issueRegion":"PA"}
    set code=##class(RushDesk.Util.Sco).CreateIssue(body,.message)
    if code'=201 quit ..Fail(500,"create_failed","SCO refused the issue: "_message)
    do ..Log("tracked",uid,before)
    set %response.Status="201 Created"
    write {"uid":(uid),"status":"open","created":true}.%ToJSON()
    quit $$$OK
}

/// The open RushDesk issues now (count and dollars at risk), taken before a change so the log can show before and after.
ClassMethod Snapshot() As %DynamicObject [ Private ]
{
    set out=""
    try {
        set result={}.%FromJSON(##class(RushDesk.API.Service).Activity("snapshot"))
        set out=result.body
    } catch {
        set out=""
    }
    quit out
}

/// Adds one line to the activity log. A failure to log never fails the change itself.
ClassMethod Log(kind As %String, uid As %String, before As %DynamicObject) [ Private ]
{
    try {
        set params={"kind":(kind),"uid":(uid),"user":($get(%rushUser,"open")),"before":(before)}
        do ##class(RushDesk.API.Service).Activity("record",params.%ToJSON())
    } catch ex {
        set ignored=ex.DisplayString()
    }
}

/// The latest changes made from RushDesk, with the open list before and after each.
ClassMethod Activity() As %Status
{
    set result={}.%FromJSON(##class(RushDesk.API.Service).Activity("list",{"limit":(..Param("limit"))}.%ToJSON()))
    set %response.Status=..StatusLine(result.status)
    write result.body.%ToJSON()
    quit $$$OK
}

/// Each shipment on the road tried alone: the open orders it would cover, ranked.
ClassMethod SimulateTrucks() As %Status
{
    quit ..Answer("simulate-trucks",{"minDays":(..Param("minDays")),"horizonDays":(..Param("horizonDays"))})
}

/// The odds of shipping a quantity of one basket by a date, with the shipments on the road delayed as their suppliers have been late before.
ClassMethod SimulatePromise() As %Status
{
    quit ..Answer("promise",{"item":(..Param("item")),"qty":(..Param("qty")),"by":(..Param("by")),"minDays":(..Param("minDays"))})
}

/// Purchase order lines that can wait because stock and the shipments on the road already cover the open orders.
ClassMethod CoveredPurchases() As %Status
{
    quit ..Answer("stop-buying",{"minDays":(..Param("minDays")),"horizonDays":(..Param("horizonDays"))})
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
        "lot_not_found":"404 Not Found",
        "supplier_not_found":"404 Not Found",
        "no_eligible_lot":"404 Not Found",
        "no_bill_of_materials":"404 Not Found",
        "issue_not_found":"404 Not Found",
        "action_not_found":"404 Not Found",
        "bad_request":"400 Bad Request",
        "unauthorized":"401 Unauthorized",
        "forbidden":"403 Forbidden",
        :"500 Internal Server Error")
}

ClassMethod Fail(status As %Integer, code As %String, message As %String) As %Status [ Private ]
{
    set %response.Status=status_" "_$case(status,400:"Bad Request",404:"Not Found",201:"Created",500:"Internal Server Error",:"Error")
    write {"error":(code),"message":(message)}.%ToJSON()
    quit $$$OK
}

/// OpenAPI 3 description of the API.
XData Spec [ MimeType = application/json ]
{
{
 "openapi": "3.0.3",
 "info": {
  "title": "RushDesk API",
  "version": "1.1.0",
  "description": "Decisions for the Monday morning at CrunchCo's warehouse, on top of InterSystems Supply Chain Orchestrator. Every route except health, this description and the sign-in needs `Authorization: Bearer <token>` from POST /v1/auth/login. Every route is read-only except POST /v1/humidity/refresh and the three POST routes that track, close or reopen an issue, which need a manager account. Times are the warehouse's local time. Paths below are relative to /api/rushdesk."
 },
 "servers": [
  {
   "url": "/api/rushdesk"
  }
 ],
 "components": {
  "securitySchemes": {
   "bearer": {
    "type": "http",
    "scheme": "bearer",
    "description": "The token returned by POST /v1/auth/login. It is valid for 12 hours."
   }
  }
 },
 "security": [
  {
   "bearer": []
  }
 ],
 "paths": {
"/v1/auth/config": {
  "get": {
   "summary": "Whether sign-in is on, and the demo accounts",
   "description": "Public. `accounts` lists the demo accounts that still use their demo password, so the sign-in screen can offer them.",
   "security": [],
   "responses": {
    "200": {
     "description": "Sign-in settings"
    }
   }
  }
 },
 "/v1/auth/login": {
  "post": {
   "summary": "Sign in",
   "description": "Send `{\"username\":\"demo\",\"password\":\"demo\"}`. Returns a signed token for the `Authorization: Bearer` header, the user and the expiry. Five wrong passwords lock the account for five minutes (429).",
   "security": [],
   "requestBody": {
    "required": true,
    "content": {
     "application/json": {
      "schema": {
       "type": "object",
       "properties": {
        "username": {
         "type": "string",
         "example": "demo"
        },
        "password": {
         "type": "string",
         "example": "demo"
        }
       }
      }
     }
    }
   },
   "responses": {
    "200": {
     "description": "Signed in"
    },
    "400": {
     "description": "Missing user name or password"
    },
    "401": {
     "description": "Wrong user name or password"
    },
    "429": {
     "description": "Locked after too many wrong passwords"
    }
   }
  }
 },
 "/v1/auth/me": {
  "get": {
   "summary": "The signed-in user",
   "description": "The user and role a token belongs to.",
   "responses": {
    "200": {
     "description": "The user"
    },
    "401": {
     "description": "No token, or it expired"
    }
   }
  }
 },
 "/v1/simulate/receipt": {
  "get": {
   "summary": "What a receipt would change",
   "description": "Covers the open store orders due within `horizonDays` twice, once with the stock on hand and once with a hypothetical receipt, and returns the order lines that start to ship, the lines that give way, what still blocks orders and a fingerprint (`receiptId`). A receipt can ship from its arrival date until `minDays` before it expires; with exactly `minDays` left on arrival it ships that day only. Read-only: nothing is reserved or written.",
   "parameters": [
    {
     "name": "item",
     "in": "query",
     "required": true,
     "schema": {
      "type": "string",
      "example": "PART001"
     },
     "description": "Part id."
    },
    {
     "name": "qty",
     "in": "query",
     "schema": {
      "type": "number",
      "default": 100
     },
     "description": "Units received."
    },
    {
     "name": "arrives",
     "in": "query",
     "schema": {
      "type": "string",
      "example": "2026-12-14"
     },
     "description": "Arrival date. Default: the as-of day."
    },
    {
     "name": "expires",
     "in": "query",
     "schema": {
      "type": "string",
      "example": "2027-03-01"
     },
     "description": "Expiration date printed on the lot. Default: 90 days after the as-of day."
    },
    {
     "name": "minDays",
     "in": "query",
     "schema": {
      "type": "integer",
      "default": 21
     },
     "description": "Shelf life a lot needs on the day it ships."
    },
    {
     "name": "horizonDays",
     "in": "query",
     "schema": {
      "type": "integer",
      "default": 21
     },
     "description": "Only order lines due within this many days count."
    },
    {
     "name": "inbound",
     "in": "query",
     "schema": {
      "type": "boolean",
      "default": false
     },
     "description": "Also count the shipments already on the road."
    },
    {
     "name": "asOf",
     "in": "query",
     "schema": {
      "type": "string",
      "example": "2026-12-11 09:00:00"
     },
     "description": "The moment to evaluate at. Default is the dataset snapshot (Friday, Dec 11, 2026 09:00)."
    }
   ],
   "responses": {
    "200": {
     "description": "The comparison",
     "content": {
      "application/json": {
       "schema": {
        "type": "object"
       }
      }
     }
    },
    "400": {
     "description": "A parameter is missing or malformed"
    },
    "404": {
     "description": "Unknown part"
    }
   }
  }
 },
 "/v1/simulate/promise": {
  "get": {
   "summary": "Can we ship N baskets of a product by a date, and how likely is it",
   "description": "Serves the open orders due by that date first, then asks for the new quantity. Each shipment on the road is delayed by a number of days drawn from its supplier's own past lateness and the plan is rerun 80 times. oddsPct is the share of runs that cover the request whole. The draw is seeded from the question. Read-only.",
   "parameters": [
    {"name": "item", "in": "query", "required": true, "schema": {"type": "string", "example": "PROD007"}},
    {"name": "qty", "in": "query", "schema": {"type": "number", "default": 100}},
    {"name": "by", "in": "query", "schema": {"type": "string", "example": "2026-12-18"}, "description": "Ship by this day. Default: a week after asOf."},
    {"name": "minDays", "in": "query", "schema": {"type": "integer", "default": 21}},
    {"name": "asOf", "in": "query", "schema": {"type": "string", "example": "2026-12-14 08:00:00"}}
   ],
   "responses": {"200": {"description": "The odds, what limits the request and a ladder of other quantities"}, "404": {"description": "Not a basket with a recipe"}}
  }
 },
 "/v1/simulate/trucks": {
  "get": {
   "summary": "Which shipment on the road is worth a call",
   "description": "Adds each shipment that has not arrived to the stock on hand, one at a time, and counts the open store orders it newly covers. Ranked by the order value it frees, then orders and arrival. Read-only: nothing is reserved or written.",
   "parameters": [
    {"name": "minDays", "in": "query", "schema": {"type": "integer", "default": 21}},
    {"name": "horizonDays", "in": "query", "schema": {"type": "integer", "default": 21}},
    {"name": "asOf", "in": "query", "schema": {"type": "string", "example": "2026-12-11 09:00:00"}, "description": "The moment to evaluate at: 2026-12-14 or 2026-12-14 08:00:00. Default is the dataset snapshot."}
   ],
   "responses": {"200": {"description": "The ranked shipments"}}
  }
 },
 "/v1/purchasing/covered": {
  "get": {
   "summary": "Purchase lines that can wait",
   "description": "Parts whose usable stock plus the shipments due inside the horizon already cover what the open orders need. Lists their purchase order lines that have not shipped yet, with the units and value that could be stopped or pushed out. Nothing is cancelled.",
   "parameters": [
    {"name": "minDays", "in": "query", "schema": {"type": "integer", "default": 21}},
    {"name": "horizonDays", "in": "query", "schema": {"type": "integer", "default": 21}},
    {"name": "asOf", "in": "query", "schema": {"type": "string", "example": "2026-12-11 09:00:00"}, "description": "The moment to evaluate at: 2026-12-14 or 2026-12-14 08:00:00. Default is the dataset snapshot."}
   ],
   "responses": {"200": {"description": "Covered parts and their purchase lines"}}
  }
 },
 "/v1/activity": {
  "get": {
   "summary": "What changed from RushDesk",
   "description": "The latest issues tracked, marked done or reopened from RushDesk: who did it, when, and the open list (count and dollars at risk) before and after. Closing or reopening is also written to SCO Issue Management.",
   "parameters": [{"name": "limit", "in": "query", "schema": {"type": "integer", "default": 50}}],
   "responses": {"200": {"description": "The activity log, newest first"}}
  }
 },
 "/v1/shortage": {
  "get": {
   "summary": "What is missing and who could deliver it",
   "description": "Plans the open order lines on the stock on hand and the shipments on the road, each `slipDays` later than promised. Lists the parts that block lines, how many units are missing, and the suppliers that delivered that part before, with their on-time share, lead time and how many of the blocked lines an order placed today could still cover. Nothing is ordered.",
   "parameters": [
    {
     "name": "slipDays",
     "in": "query",
     "schema": {
      "type": "integer",
      "minimum": 0,
      "maximum": 60,
      "default": 0,
      "example": 7
     },
     "description": "Days every shipment on the road runs late."
    },
    {
     "name": "minDays",
     "in": "query",
     "schema": {
      "type": "integer",
      "default": 21
     },
     "description": "Days of shelf life a lot needs to ship."
    },
    {
     "name": "horizonDays",
     "in": "query",
     "schema": {
      "type": "integer",
      "default": 21
     },
     "description": "Order lines due within this many days are planned."
    }
   ],
   "responses": {
    "200": {
     "description": "Blocked lines and the parts behind them"
    }
   }
  }
 },
 "/v1/simulate/hold": {
  "get": {
   "summary": "What a quality hold on one lot would cost",
   "description": "Covers the open store orders due within `horizonDays` with every lot on the shelf, then again without one lot, and returns the order lines that lose their cover. Without `lot`, every in-stock lot of the item is tried and ranked by the order value that would be lost, which is the order to inspect them in. Read-only: nothing is held, reserved or written.",
   "parameters": [
    {
     "name": "item",
     "in": "query",
     "required": true,
     "schema": {
      "type": "string",
      "example": "PART002"
     },
     "description": "The part whose lot is held."
    },
    {
     "name": "lot",
     "in": "query",
     "schema": {
      "type": "string",
      "example": "LOT-BC683E3B"
     },
     "description": "Lot label or id. Leave empty to rank every lot of the item."
    },
    {
     "name": "inbound",
     "in": "query",
     "schema": {
      "type": "boolean",
      "default": false
     },
     "description": "Count the shipments on the road as supply too."
    },
    {
     "name": "minDays",
     "in": "query",
     "schema": {
      "type": "integer",
      "default": 21
     }
    },
    {
     "name": "horizonDays",
     "in": "query",
     "schema": {
      "type": "integer",
      "default": 21
     }
    },
    {
     "name": "asOf",
     "in": "query",
     "schema": {
      "type": "string",
      "example": "2026-12-11 09:00:00"
     },
     "description": "The moment to evaluate at: 2026-12-14 or 2026-12-14 08:00:00. Default is the dataset snapshot (Friday, Dec 11, 2026 09:00)."
    }
   ],
   "responses": {
    "200": {
     "description": "The loss, or the ranked lots"
    },
    "400": {
     "description": "Missing item"
    },
    "404": {
     "description": "Unknown item or lot"
    }
   }
  }
 },
 "/v1/simulate/delay": {
  "get": {
   "summary": "How late can the shipments run",
   "description": "Delays the shipments on the road by 0 to 14 days and reports, per delay, the order lines that could ship on time and no longer can. Without `supplier` every shipment is late; with it only that supplier's. The overview lists each supplier on its own.",
   "parameters": [
    {
     "name": "supplier",
     "in": "query",
     "schema": {
      "type": "string",
      "example": "SUP-0005"
     },
     "description": "Limit the delay to one supplier."
    },
    {
     "name": "minDays",
     "in": "query",
     "schema": {
      "type": "integer",
      "default": 21
     }
    },
    {
     "name": "horizonDays",
     "in": "query",
     "schema": {
      "type": "integer",
      "default": 21
     }
    },
    {
     "name": "asOf",
     "in": "query",
     "schema": {
      "type": "string",
      "example": "2026-12-11 09:00:00"
     },
     "description": "The moment to evaluate at. Default is the dataset snapshot (Friday, Dec 11, 2026 09:00)."
    }
   ],
   "responses": {
    "200": {
     "description": "The delay curve",
     "content": {
      "application/json": {
       "schema": {
        "type": "object"
       }
      }
     }
    },
    "404": {
     "description": "Unknown supplier"
    }
   }
  }
 },
 "/v1/production": {
  "get": {
   "summary": "Error statistics of the production",
   "description": "Errors, warnings and alerts per host and over time, the messages that ended in error and the most frequent problem texts, read from the event log of the running production. Implements the idea DPI-I-772.",
   "parameters": [
    {
     "name": "hours",
     "in": "query",
     "schema": {
      "type": "integer",
      "default": 168,
      "minimum": 1,
      "maximum": 2160
     },
     "description": "Size of the window. Up to 48 hours the chart buckets are hours, above that days."
    }
   ],
   "responses": {
    "200": {
     "description": "The statistics",
     "content": {
      "application/json": {
       "schema": {
        "type": "object"
       }
      }
     }
    }
   }
  }
 },
 "/v1/actions/{id}/track": {
  "post": {
   "summary": "Raise a SCO issue for an item of today's list",
   "description": "Creates the issue behind an action of the brief (id as listed in `/v1/brief`). Answers 201 when created and 200 when it is already open.",
   "parameters": [
    {
     "name": "id",
     "in": "path",
     "required": true,
     "schema": {
      "type": "string",
      "example": "expired"
     }
    },
    {
     "name": "asOf",
     "in": "query",
     "schema": {
      "type": "string",
      "example": "2026-12-11 09:00:00"
     },
     "description": "The moment to evaluate at. Default is the dataset snapshot (Friday, Dec 11, 2026 09:00)."
    }
   ],
   "responses": {
    "200": {
     "description": "Already open"
    },
    "201": {
     "description": "Created"
    },
    "404": {
     "description": "No such action"
    }
   }
  }
 },
 "/v1/issues/{uid}/close": {
  "post": {
   "summary": "Mark an issue done",
   "description": "Closes an issue raised by RushDesk (uid starting HUM- or RD-) in SCO Issue Management with the resolution note 'Marked done in RushDesk'. A damp-spell alert closed this way is not raised again by the weather refresh.",
   "parameters": [
    {
     "name": "uid",
     "in": "path",
     "required": true,
     "schema": {
      "type": "string"
     }
    }
   ],
   "responses": {
    "200": {
     "description": "Closed"
    },
    "404": {
     "description": "Not found, or not an issue of this application"
    }
   }
  }
 },
 "/v1/issues/{uid}/reopen": {
  "post": {
   "summary": "Open an issue again",
   "parameters": [
    {
     "name": "uid",
     "in": "path",
     "required": true,
     "schema": {
      "type": "string"
     }
    }
   ],
   "responses": {
    "200": {
     "description": "Open"
    },
    "404": {
     "description": "Not found, or not an issue of this application"
    }
   }
  }
 },
  "/v1/items/{id}/next-lot": {
   "get": {
    "summary": "The in-stock lot that expires next",
    "description": "Returns the lot to pick next for an item: the in-stock lot with the earliest expiration date, skipping expired lots, empty lots and lots that expire within `minDays` days (default 21). Lots that expire on the boundary day are shippable. Alternatives are the next lots in line. When nothing qualifies the answer is 404 with the reason and counts of what was skipped.",
    "parameters": [
     {
      "name": "id",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string",
       "example": "PART003"
      },
      "description": "Item id, for example PART003 (Butter Sugar Cookies)"
     },
     {
      "name": "minDays",
      "in": "query",
      "schema": {
       "type": "integer",
       "default": 21
      },
      "description": "Days of shelf life a lot must still have to be shippable."
     },
     {
      "name": "asOf",
      "in": "query",
      "schema": {
       "type": "string",
       "example": "2026-12-11 09:00:00"
      },
      "description": "The moment to evaluate at: 2026-12-14 or 2026-12-14 08:00:00. Default is the dataset snapshot (Friday, Dec 11, 2026 09:00)."
     },
     {
      "name": "risk",
      "in": "query",
      "schema": {
       "type": "string",
       "enum": [
        "true",
        "false"
       ],
       "default": "true"
      },
      "description": "Add the humidity risk of each lot's zone."
     }
    ],
    "responses": {
     "200": {
      "description": "A lot to pick",
      "content": {
       "application/json": {
        "schema": {
         "type": "object",
         "properties": {
          "item": {
           "type": "object"
          },
          "asOf": {
           "type": "string"
          },
          "minShelfDays": {
           "type": "integer"
          },
          "shippableFrom": {
           "type": "string"
          },
          "lotsInStock": {
           "type": "integer"
          },
          "skipped": {
           "type": "object",
           "properties": {
            "expired": {
             "type": "integer"
            },
            "tooSoon": {
             "type": "integer"
            },
            "empty": {
             "type": "integer"
            }
           }
          },
          "lot": {
           "type": "object",
           "properties": {
            "lotId": {
             "type": "string"
            },
            "lotLabel": {
             "type": "string",
             "example": "LOT-111F92EF"
            },
            "quantity": {
             "type": "number"
            },
            "available": {
             "type": "number"
            },
            "expires": {
             "type": "string",
             "example": "2027-01-11 14:26:00"
            },
            "daysLeft": {
             "type": "number",
             "example": 31.2
            },
            "state": {
             "type": "string",
             "enum": [
              "eligible",
              "too-soon",
              "expired",
              "empty"
             ]
            },
            "zone": {
             "type": "string"
            },
            "bay": {
             "type": "string"
            },
            "humidityRisk": {
             "type": "string",
             "enum": [
              "Low",
              "Medium",
              "High"
             ]
            }
           }
          },
          "alternatives": {
           "type": "array",
           "items": {
            "type": "object",
            "properties": {
             "lotId": {
              "type": "string"
             },
             "lotLabel": {
              "type": "string",
              "example": "LOT-111F92EF"
             },
             "quantity": {
              "type": "number"
             },
             "available": {
              "type": "number"
             },
             "expires": {
              "type": "string",
              "example": "2027-01-11 14:26:00"
             },
             "daysLeft": {
              "type": "number",
              "example": 31.2
             },
             "state": {
              "type": "string",
              "enum": [
               "eligible",
               "too-soon",
               "expired",
               "empty"
              ]
             },
             "zone": {
              "type": "string"
             },
             "bay": {
              "type": "string"
             },
             "humidityRisk": {
              "type": "string",
              "enum": [
               "Low",
               "Medium",
               "High"
              ]
             }
            }
           }
          }
         }
        }
       }
      }
     },
     "404": {
      "description": "`item_not_found` or `no_eligible_lot`"
     }
    }
   }
  },
  "/v1/items/{id}/lots": {
   "get": {
    "summary": "Every lot of an item with its verdict, in pick order",
    "description": "",
    "parameters": [
     {
      "name": "id",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string"
      }
     },
     {
      "name": "minDays",
      "in": "query",
      "schema": {
       "type": "integer",
       "default": 21
      },
      "description": "Days of shelf life a lot must still have to be shippable."
     },
     {
      "name": "asOf",
      "in": "query",
      "schema": {
       "type": "string",
       "example": "2026-12-11 09:00:00"
      },
      "description": "The moment to evaluate at: 2026-12-14 or 2026-12-14 08:00:00. Default is the dataset snapshot (Friday, Dec 11, 2026 09:00)."
     }
    ],
    "responses": {
     "200": {
      "description": "Success"
     },
     "400": {
      "description": "Bad parameter"
     },
     "404": {
      "description": "Unknown id or nothing to return"
     }
    }
   }
  },
  "/v1/items": {
   "get": {
    "summary": "Items that have stock",
    "description": "",
    "parameters": [
     {
      "name": "q",
      "in": "query",
      "schema": {
       "type": "string"
      },
      "description": "Filter by id, name or family"
     },
     {
      "name": "asOf",
      "in": "query",
      "schema": {
       "type": "string",
       "example": "2026-12-11 09:00:00"
      },
      "description": "The moment to evaluate at: 2026-12-14 or 2026-12-14 08:00:00. Default is the dataset snapshot (Friday, Dec 11, 2026 09:00)."
     }
    ],
    "responses": {
     "200": {
      "description": "Success"
     },
     "400": {
      "description": "Bad parameter"
     },
     "404": {
      "description": "Unknown id or nothing to return"
     }
    }
   }
  },
  "/v1/lots/expiring": {
   "get": {
    "summary": "Expired stock and stock that expires soon, with the share of inventory at risk",
    "description": "",
    "parameters": [
     {
      "name": "withinDays",
      "in": "query",
      "schema": {
       "type": "integer",
       "default": 21
      }
     },
     {
      "name": "asOf",
      "in": "query",
      "schema": {
       "type": "string",
       "example": "2026-12-11 09:00:00"
      },
      "description": "The moment to evaluate at: 2026-12-14 or 2026-12-14 08:00:00. Default is the dataset snapshot (Friday, Dec 11, 2026 09:00)."
     }
    ],
    "responses": {
     "200": {
      "description": "Success"
     },
     "400": {
      "description": "Bad parameter"
     },
     "404": {
      "description": "Unknown id or nothing to return"
     }
    }
   }
  },
  "/v1/baskets/{id}/pick": {
   "get": {
    "summary": "Lots to pull to pack a number of baskets, following the bill of materials",
    "description": "",
    "parameters": [
     {
      "name": "id",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string",
       "example": "PROD002"
      }
     },
     {
      "name": "qty",
      "in": "query",
      "schema": {
       "type": "integer",
       "default": 1
      }
     },
     {
      "name": "minDays",
      "in": "query",
      "schema": {
       "type": "integer",
       "default": 21
      },
      "description": "Days of shelf life a lot must still have to be shippable."
     },
     {
      "name": "asOf",
      "in": "query",
      "schema": {
       "type": "string",
       "example": "2026-12-11 09:00:00"
      },
      "description": "The moment to evaluate at: 2026-12-14 or 2026-12-14 08:00:00. Default is the dataset snapshot (Friday, Dec 11, 2026 09:00)."
     }
    ],
    "responses": {
     "200": {
      "description": "Success"
     },
     "400": {
      "description": "Bad parameter"
     },
     "404": {
      "description": "Unknown id or nothing to return"
     }
    }
   }
  },
  "/v1/brief": {
   "get": {
    "summary": "Everything the Monday brief shows, in one answer",
    "description": "Suppliers, pack readiness, expiring stock, sales orders, revenue, humidity spells, open issues and the ranked to-do list.",
    "parameters": [
     {
      "name": "asOf",
      "in": "query",
      "schema": {
       "type": "string",
       "example": "2026-12-11 09:00:00"
      },
      "description": "The moment to evaluate at: 2026-12-14 or 2026-12-14 08:00:00. Default is the dataset snapshot (Friday, Dec 11, 2026 09:00)."
     }
    ],
    "responses": {
     "200": {
      "description": "Success"
     },
     "400": {
      "description": "Bad parameter"
     },
     "404": {
      "description": "Unknown id or nothing to return"
     }
    }
   }
  },
  "/v1/suppliers": {
   "get": {
    "summary": "On-time delivery by supplier, with shipments on the road",
    "description": "",
    "parameters": [
     {
      "name": "asOf",
      "in": "query",
      "schema": {
       "type": "string",
       "example": "2026-12-11 09:00:00"
      },
      "description": "The moment to evaluate at: 2026-12-14 or 2026-12-14 08:00:00. Default is the dataset snapshot (Friday, Dec 11, 2026 09:00)."
     }
    ],
    "responses": {
     "200": {
      "description": "Success"
     },
     "400": {
      "description": "Bad parameter"
     },
     "404": {
      "description": "Unknown id or nothing to return"
     }
    }
   }
  },
  "/v1/suppliers/{id}": {
   "get": {
    "summary": "One supplier: late deliveries, weekly trend, what it supplies, who to call",
    "description": "",
    "parameters": [
     {
      "name": "id",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string",
       "example": "SUP-0005"
      }
     },
     {
      "name": "asOf",
      "in": "query",
      "schema": {
       "type": "string",
       "example": "2026-12-11 09:00:00"
      },
      "description": "The moment to evaluate at: 2026-12-14 or 2026-12-14 08:00:00. Default is the dataset snapshot (Friday, Dec 11, 2026 09:00)."
     }
    ],
    "responses": {
     "200": {
      "description": "Success"
     },
     "400": {
      "description": "Bad parameter"
     },
     "404": {
      "description": "Unknown id or nothing to return"
     }
    }
   }
  },
  "/v1/orders": {
   "get": {
    "summary": "Late sales orders and delivery performance",
    "description": "",
    "parameters": [
     {
      "name": "asOf",
      "in": "query",
      "schema": {
       "type": "string",
       "example": "2026-12-11 09:00:00"
      },
      "description": "The moment to evaluate at: 2026-12-14 or 2026-12-14 08:00:00. Default is the dataset snapshot (Friday, Dec 11, 2026 09:00)."
     }
    ],
    "responses": {
     "200": {
      "description": "Success"
     },
     "400": {
      "description": "Bad parameter"
     },
     "404": {
      "description": "Unknown id or nothing to return"
     }
    }
   }
  },
  "/v1/revenue": {
   "get": {
    "summary": "Revenue by product, booked and still open",
    "description": "",
    "parameters": [
     {
      "name": "asOf",
      "in": "query",
      "schema": {
       "type": "string",
       "example": "2026-12-11 09:00:00"
      },
      "description": "The moment to evaluate at: 2026-12-14 or 2026-12-14 08:00:00. Default is the dataset snapshot (Friday, Dec 11, 2026 09:00)."
     }
    ],
    "responses": {
     "200": {
      "description": "Success"
     },
     "400": {
      "description": "Bad parameter"
     },
     "404": {
      "description": "Unknown id or nothing to return"
     }
    }
   }
  },
  "/v1/humidity": {
   "get": {
    "summary": "Hourly humidity, damp spells and exposure by warehouse zone",
    "description": "`feed` says whether the stored readings reach the as-of moment (`ok`), stopped hours earlier (`stale`) or are missing (`empty`), so a quiet forecast is not mistaken for dry air.",
    "parameters": [
     {
      "name": "asOf",
      "in": "query",
      "schema": {
       "type": "string",
       "example": "2026-12-11 09:00:00"
      },
      "description": "The moment to evaluate at: 2026-12-14 or 2026-12-14 08:00:00. Default is the dataset snapshot (Friday, Dec 11, 2026 09:00)."
     }
    ],
    "responses": {
     "200": {
      "description": "Success"
     },
     "400": {
      "description": "Bad parameter"
     },
     "404": {
      "description": "Unknown id or nothing to return"
     }
    }
   }
  },
  "/v1/issues": {
   "get": {
    "summary": "Open SCO issues, humidity alerts included",
    "description": "",
    "parameters": [
     {
      "name": "asOf",
      "in": "query",
      "schema": {
       "type": "string",
       "example": "2026-12-11 09:00:00"
      },
      "description": "The moment to evaluate at: 2026-12-14 or 2026-12-14 08:00:00. Default is the dataset snapshot (Friday, Dec 11, 2026 09:00)."
     }
    ],
    "responses": {
     "200": {
      "description": "Success"
     },
     "400": {
      "description": "Bad parameter"
     },
     "404": {
      "description": "Unknown id or nothing to return"
     }
    }
   }
  },
  "/v1/kpis": {
   "get": {
    "summary": "Values of the SCO Business KPIs",
    "responses": {
     "200": {
      "description": "KPI values as SCO returns them"
     }
    }
   }
  },
  "/v1/humidity/refresh": {
   "post": {
    "summary": "Pull the weather again and raise the humidity issues",
    "description": "Runs the weather service of the Interoperability production. Uses Open-Meteo, and falls back to the recorded series when the network is not available.",
    "parameters": [
     {
      "name": "asOf",
      "in": "query",
      "schema": {
       "type": "string",
       "example": "2026-12-11 09:00:00"
      },
      "description": "The moment to evaluate at: 2026-12-14 or 2026-12-14 08:00:00. Default is the dataset snapshot (Friday, Dec 11, 2026 09:00)."
     }
    ],
    "responses": {
     "200": {
      "description": "What was stored and which issues were created, updated or closed"
     }
    }
   }
  },
  "/v1/meta": {
   "get": {
    "summary": "Settings, as-of presets and thresholds",
    "responses": {
     "200": {
      "description": "OK"
     }
    }
   }
  },
  "/v1/health": {
   "get": {
    "summary": "Liveness",
    "responses": {
     "200": {
      "description": "OK"
     }
    }
   }
  }
 }
}
}

}
