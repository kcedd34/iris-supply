/// Adds the objects RushDesk needs to the SCO data model, through the data model API.
/// Each object becomes a regular SC_Data table with its own REST endpoints, like the built-in ones.
Class RushDesk.Install.Model
{

/// Creates every custom object that does not exist yet.
ClassMethod Run() As %Status
{
    set st=$$$OK
    set defs=..Definitions()
    set iter=defs.%GetIterator()
    while iter.%GetNext(,.def) {
        if ..Exists(def.objectName) continue
        set st=..Create(def)
        if $$$ISERR(st) quit
    }
    quit st
}

ClassMethod Exists(name As %String) As %Boolean
{
    &sql(SELECT COUNT(*) INTO :n FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA='SC_Data' AND TABLE_NAME=:name)
    quit +$get(n)>0
}

ClassMethod Create(def As %DynamicObject) As %Status
{
    new %response,%request
    set %response=##class(%CSP.Response).%New()
    set %request=##class(%CSP.Request).%New()
    try {
        set result=##class(scmodelAPI.impl).CreateCustomObject(def)
    } catch ex {
        return ex.AsStatus()
    }
    if +%response.Status>=400 return $$$ERROR($$$GeneralError,"Could not create "_def.objectName_": HTTP "_%response.Status)
    quit $$$OK
}

ClassMethod Attr(name As %String, type As %String, required As %Boolean, description As %String) As %DynamicObject [ Private ]
{
    quit {"name":(name),"dataType":(type),"required":(required),"description":(description)}
}

/// The custom objects, as the data model API expects them.
ClassMethod Definitions() As %DynamicArray
{
    set a=[]
    do a.%Push({
        "objectName":"WarehouseHumidity",
        "description":"Hourly relative humidity at a warehouse location, observed or forecast",
        "attributes":[
            (..Attr("locationId","String",1,"Warehouse location")),
            (..Attr("observedAt","DateTime",1,"Hour the reading applies to")),
            (..Attr("relativeHumidity","Numeric",1,"Relative humidity percent")),
            (..Attr("temperatureC","Numeric",0,"Air temperature in Celsius")),
            (..Attr("dewPointC","Numeric",0,"Dew point in Celsius")),
            (..Attr("isForecast","Integer",0,"One when the value is a forecast")),
            (..Attr("readingSource","String",0,"Weather source"))
        ]})
    do a.%Push({
        "objectName":"WarehouseZone",
        "description":"An area of the warehouse with a measure of how open it is to outside air",
        "attributes":[
            (..Attr("name","String",1,"Zone name")),
            (..Attr("exposure","Numeric",1,"Exposure to outside air from zero to one")),
            (..Attr("note","String",0,"What makes the zone damp or dry"))
        ]})
    do a.%Push({
        "objectName":"LotPlacement",
        "description":"Where an inventory lot is stored in the warehouse",
        "attributes":[
            (..Attr("inventoryId","String",1,"Product inventory lot")),
            (..Attr("zoneId","String",1,"Warehouse zone")),
            (..Attr("bay","String",0,"Rack bay"))
        ]})
    do a.%Push({
        "objectName":"SupplierContact",
        "description":"Who to call at a supplier",
        "attributes":[
            (..Attr("supplierId","String",1,"Supplier")),
            (..Attr("contactName","String",1,"Contact person")),
            (..Attr("contactRole","String",0,"Role")),
            (..Attr("phone","String",0,"Phone number")),
            (..Attr("email","String",0,"Email address"))
        ]})
    do a.%Push({
        "objectName":"HumiditySensitivity",
        "description":"How strongly a product family reacts to damp air",
        "attributes":[
            (..Attr("sensitivity","Numeric",1,"Sensitivity from zero to one")),
            (..Attr("effect","String",0,"What damp air does to the product"))
        ]})
    quit a
}

}
