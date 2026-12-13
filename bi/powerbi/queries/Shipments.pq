// Every supply shipment, read page by page from the SCO Data API (pageIndex starts at 0).
// OnTheRoad: no arrival recorded yet. DaysLate: arrival (or the estimate, while on the road) after the requested date.
let
    Url = "http://localhost:52773/api/SC/scdata/v1/supplyshipments",
    Page = (i as number) as list =>
        Json.Document(Web.Contents(Url, [Query = [pageSize = "500", pageIndex = Text.From(i)], Headers = [Accept = "application/json"]])),
    Pages = List.Generate(
        () => [i = 0, rows = Page(0)],
        each List.Count([rows]) > 0,
        each [i = [i] + 1, rows = Page([i] + 1)],
        each [rows]),
    Fields = {"uid", "supplierId", "status", "requestedTimeOfArrival", "estimatedTimeOfArrival", "actualTimeOfArrival"},
    AsTable = Table.FromRecords(
        List.Transform(List.Combine(Pages), each Record.SelectFields(_, Fields, MissingField.UseNull))),
    Typed = Table.TransformColumnTypes(AsTable, {
        {"uid", type text}, {"supplierId", type text}, {"status", type text},
        {"requestedTimeOfArrival", type datetimezone}, {"estimatedTimeOfArrival", type datetimezone},
        {"actualTimeOfArrival", type datetimezone}}),
    OnTheRoad = Table.AddColumn(Typed, "OnTheRoad", each [actualTimeOfArrival] = null, type logical),
    DaysLate = Table.AddColumn(OnTheRoad, "DaysLate", each
        let
            arrival = if [actualTimeOfArrival] <> null then [actualTimeOfArrival] else [estimatedTimeOfArrival]
        in
            if arrival = null or [requestedTimeOfArrival] = null then null
            else Duration.Days(Date.From(arrival) - Date.From([requestedTimeOfArrival])),
        Int64.Type),
    IsLate = Table.AddColumn(DaysLate, "IsLate", each [DaysLate] <> null and [DaysLate] > 0, type logical)
in
    IsLate
