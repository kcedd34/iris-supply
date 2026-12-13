// The Business KPI RushDeskSupplierOnTime, one value per supplier, straight from the SCO KPI API.
let
    Source = Json.Document(Web.Contents("http://localhost:52773/api/SC/scbi/v1/kpi/values/RushDeskSupplierOnTime",
        [Query = [expandDimension = "supplier"], Headers = [Accept = "application/json"]])),
    AsTable = Table.FromRecords(Source[values], {"label", "value", "details"}),
    Expanded = Table.ExpandRecordColumn(AsTable, "details", {"rawValue", "baseValue"}, {"OnTimeDeliveries", "Deliveries"}),
    Renamed = Table.RenameColumns(Expanded, {{"label", "Supplier"}, {"value", "OnTimePct"}}),
    Typed = Table.TransformColumnTypes(Renamed, {
        {"Supplier", type text}, {"OnTimePct", type number}, {"OnTimeDeliveries", Int64.Type}, {"Deliveries", Int64.Type}})
in
    Typed
