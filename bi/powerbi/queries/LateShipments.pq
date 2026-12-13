// Shipments still on the road that are due after the requested date: the call list, worst first.
let
    Source = Shipments,
    Late = Table.SelectRows(Source, each [OnTheRoad] = true and [IsLate] = true),
    Slim = Table.SelectColumns(Late, {"uid", "supplierId", "requestedTimeOfArrival", "estimatedTimeOfArrival", "DaysLate"})
in
    Slim
