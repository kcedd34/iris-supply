// Suppliers of the CrunchCo dataset, read from the SCO Data API.
let
    Source = Json.Document(Web.Contents("http://localhost:52773/api/SC/scdata/v1/suppliers",
        [Query = [pageSize = "500", pageIndex = "0"], Headers = [Accept = "application/json"]])),
    AsTable = Table.FromRecords(
        List.Transform(Source, each Record.SelectFields(_, {"uid", "name", "type"}, MissingField.UseNull))),
    Typed = Table.TransformColumnTypes(AsTable, {{"uid", type text}, {"name", type text}, {"type", type text}})
in
    Typed
