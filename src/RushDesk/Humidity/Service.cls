/// Stores humidity readings and turns damp spells into issues.
Class RushDesk.Humidity.Service
{

Parameter SOURCE = "RushDesk Humidity";

/// Inserts or updates hourly readings (a JSON array of {observedAt, relativeHumidity, ...}). Returns the rows written.
ClassMethod Ingest(readings As %DynamicArray, location As %String) As %Integer [ Language = python ]
{
    import json
    import iris
    rows = json.loads(readings._ToJSON())
    columns = ["relativeHumidity", "temperatureC", "dewPointC", "isForecast", "readingSource"]
    count = 0
    for r in rows:
        uid = location + "|" + r["observedAt"]
        values = {"relativeHumidity": r["relativeHumidity"], "temperatureC": r.get("temperatureC"),
                  "dewPointC": r.get("dewPointC"), "isForecast": int(r.get("isForecast") or 0),
                  "readingSource": r.get("source")}
        present = [c for c in columns if values[c] is not None]
        existing = list(iris.sql.exec("SELECT COUNT(*) FROM SC_Data.WarehouseHumidity WHERE uid = ?", uid))[0][0]
        if existing:
            # A missing value is written as NULL in the statement itself: a Python None cannot be bound.
            sets = ", ".join([f"{c}=?" for c in present] + [f"{c}=NULL" for c in columns if c not in present])
            iris.sql.exec(f"UPDATE SC_Data.WarehouseHumidity SET locationId=?, observedAt=?, {sets} WHERE uid=?",
                          location, r["observedAt"], *[values[c] for c in present], uid)
        else:
            names = ", ".join(["locationId", "observedAt", *present, "uid"])
            marks = ", ".join("?" for _ in range(len(present) + 3))
            iris.sql.exec(f"INSERT INTO SC_Data.WarehouseHumidity ({names}) VALUES ({marks})",
                          location, r["observedAt"], *[values[c] for c in present], uid)
        count += 1
    return count
}

/// Loads the recorded series shipped with the application. Returns the readings stored.
ClassMethod LoadReplay(asOf As %String = "") As %Integer
{
    set asOf=##class(RushDesk.Config).AsOf(asOf)
    set readings=..ReplayReadings(asOf)
    quit ..Ingest(readings,##class(RushDesk.Config).Get("warehouse"))
}

/// The recorded readings as a JSON array. Hours after asOf are flagged as forecast.
ClassMethod ReplayReadings(asOf As %String) As %DynamicArray [ Language = python ]
{
    import json
    import sys
    import iris
    sys.path.insert(0, iris.cls("RushDesk.Config").PythonPath())
    from rushdesk import weather
    rows = weather.read_replay(iris.cls("RushDesk.Config").DataDir("weather/harrisburg-hourly.csv"), asOf)
    return iris.cls("%DynamicArray")._FromJSON(json.dumps(rows))
}

/// Pulls the weather again and re-evaluates the damp spells. Goes through the Interoperability production when it
/// is running, so the run shows up in its message trace; otherwise it falls back to the recorded series.
ClassMethod Refresh(asOf As %String = "") As %DynamicObject
{
    if ##class(Ens.Director).IsProductionRunning() {
        set status=##class(Ens.Director).CreateBusinessService("RushDesk.WeatherService",.service)
        if $$$ISOK(status) set status=service.ProcessInput(##class(Ens.StringRequest).%New(asOf),.output)
        if $$$ISOK(status),$isobject($get(output)) quit {}.%FromJSON(output.StringValue)
        quit {"error":"refresh_failed","message":($system.Status.GetOneLineErrorText(status))}
    }
    set readings=..LoadReplay(asOf)
    set result=..Evaluate(asOf)
    set result.source="replay"
    set result.readings=readings
    quit result
}

/// The damp spells that matter at asOf, with their severity and the lots at risk, as JSON.
ClassMethod Assess(asOf As %String, location As %String) As %String [ Language = python ]
{
    import json
    import sys
    import iris
    sys.path.insert(0, iris.cls("RushDesk.Config").PythonPath())
    from rushdesk import humidity
    cfg = {
        "high": float(iris.cls("RushDesk.Config").Get("humidityHigh")),
        "critical": float(iris.cls("RushDesk.Config").Get("humidityCritical")),
        "hours": int(iris.cls("RushDesk.Config").Get("humidityHours")),
        "horizon": int(iris.cls("RushDesk.Config").Get("humidityHorizonHours")),
        "mergeGap": int(iris.cls("RushDesk.Config").Get("humidityMergeGap")),
    }
    run = lambda sql, *args: iris.sql.exec(sql, *args)
    readings = humidity.load_readings(run, location)
    lots = humidity.load_lots(run)
    spells = humidity.assess(readings, lots, asOf, cfg, location)
    for spell in spells:
        spell["description"] = humidity.describe(spell)
    return json.dumps(spells)
}

/// Creates or refreshes one issue per damp spell and closes the alerts the forecast no longer supports.
/// Returns {spells, created, updated, closed}.
ClassMethod Evaluate(asOf As %String = "") As %DynamicObject
{
    set asOf=##class(RushDesk.Config).AsOf(asOf)
    set location=##class(RushDesk.Config).Get("warehouse")
    set spells=[].%FromJSON(..Assess(asOf,location))
    set result={"asOf":(asOf),"spells":(spells.%Size()),"created":0,"updated":0,"closed":0,"issues":[]}
    kill keep
    set iter=spells.%GetIterator()
    while iter.%GetNext(,.spell) {
        set uid=spell.uid, keep(uid)=1
        // issueData holds 512 characters: the window, the peak and the three products to move first.
        set data={"start":(spell.start),"end":(spell.end),"hours":(spell.hours),"peak":(spell.peak),"highRiskLots":(spell.highRiskLots),"moveFirst":[]}
        set seen=0
        set lotIter=spell.lots.%GetIterator()
        while lotIter.%GetNext(,.lot) {
            if lot.label'="High" continue
            if '$data(names(lot.productName)) { set names(lot.productName)=1, seen=seen+1 do data.moveFirst.%Push(lot.productName) }
            if seen>=3 quit
        }
        kill names
        set body={"description":(spell.description),"severity":(spell.severity),"urgency":(spell.urgency),
                  "status":"open","issueData":(data.%ToJSON())}
        set current=##class(RushDesk.Util.Sco).StatusOf(uid)
        if current="closed",##class(RushDesk.Util.Sco).ResolutionOf(uid)[##class(RushDesk.API.Router).#DONENOTE {
            // Someone marked this alert done on the RushDesk screen: leave it alone.
            do result.issues.%Push({"uid":(uid),"severity":(spell.severity),"urgency":(spell.urgency),"done":true})
            continue
        }
        if current="closed" {
            // The forecast changed its mind after the alert was closed: raise a fresh one.
            do ##class(RushDesk.Util.Sco).DeleteIssue(uid)
            set current=""
        }
        if current'="" {
            do ##class(RushDesk.Util.Sco).UpdateIssue(uid,body)
            set result.updated=result.updated+1
        } else {
            set body.uid=uid
            set body.triggerType="externalEvent"
            set body.impactedObjectType="Location"
            set body.impactedObjectId=location
            set body.source=..#SOURCE
            set body.issueCategory="Humidity"
            set body.issueRegion="PA"
            set code=##class(RushDesk.Util.Sco).CreateIssue(body,.message)
            if code=201 {
                set result.created=result.created+1
            } else {
                do result.issues.%Push({"uid":(uid),"error":(code),"message":(message)})
            }
        }
        do result.issues.%Push({"uid":(uid),"severity":(spell.severity),"urgency":(spell.urgency)})
    }
    set result.closed=..CloseStale(.keep,asOf)
    quit result
}

/// Closes open humidity issues whose spell is no longer forecast and has not started, or has already ended.
ClassMethod CloseStale(ByRef keep, asOf As %String) As %Integer
{
    set closed=0
    set rs=##class(%SQL.Statement).%ExecDirect(,"SELECT uid, issueData FROM SC_Data.Issue WHERE source = ? AND status <> 'closed' AND uid %STARTSWITH 'HUM-'",..#SOURCE)
    while rs.%Next() {
        set uid=rs.%Get("uid")
        set data={}.%FromJSON(rs.%Get("issueData"))
        set ended=(data.end'="")&&(data.end']asOf)
        if ended {
            if ##class(RushDesk.Util.Sco).CloseIssue(uid,"The damp spell has ended.")=200 set closed=closed+1
            continue
        }
        if $data(keep(uid)) continue
        if ..SpellStarted(uid,asOf) continue
        if ##class(RushDesk.Util.Sco).CloseIssue(uid,"The forecast no longer shows this damp spell.")=200 set closed=closed+1
    }
    quit closed
}

/// HUM-2026121310-LOC... carries the spell start; true when it is not after asOf.
ClassMethod SpellStarted(uid As %String, asOf As %String) As %Boolean
{
    set stamp=$piece(uid,"-",2)
    set start=$extract(stamp,1,4)_"-"_$extract(stamp,5,6)_"-"_$extract(stamp,7,8)_" "_$extract(stamp,9,10)_":00:00"
    quit start']asOf
}

}
