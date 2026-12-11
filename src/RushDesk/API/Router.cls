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
{
 "openapi": "3.0.3",
 "info": {
  "title": "RushDesk API",
  "version": "1.0.0",
  "description": "Decisions for the Monday morning at CrunchCo's warehouse, on top of InterSystems Supply Chain Orchestrator. Every route is read-only except POST /v1/humidity/refresh. Times are the warehouse's local time. Paths below are relative to /api/rushdesk."
 },
 "servers": [
  {
   "url": "/api/rushdesk"
  }
 ],
 "paths": {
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
