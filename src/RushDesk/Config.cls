/// Runtime settings, kept in ^RushDesk.Config so a reviewer can change them without a rebuild.
Class RushDesk.Config
{

/// The moment the CrunchCo dataset was captured: Friday, December 11, 2026, in the middle of the holiday rush.
Parameter SNAPSHOT = "2026-12-11 09:00:00";

ClassMethod Defaults(key As %String) As %String
{
    quit $case(key,
        "clock": "snapshot",
        "minShelfDays": 21,
        "onTimeToleranceDays": 0,
        "warehouse": "LOC-WARE-001",
        "humidityHigh": 80,
        "humidityCritical": 90,
        "humidityHorizonHours": 72,
        "humidityMergeGap": 6,
        "humidityHours": 6,
        "weatherMode": "auto",
        "weatherLat": 40.26407,
        "weatherLon": -76.79541,
        "draftyFactor": 1.08,
        "onTimeWarning": 80,
        "onTimeWatch": 90,
        "auth": "on",
        "authHint": "on",
        : "")
}

ClassMethod Get(key As %String) As %String
{
    quit $get(^RushDesk.Config(key), ..Defaults(key))
}

ClassMethod Put(key As %String, value As %String)
{
    set ^RushDesk.Config(key)=value
}

/// Where the application files (python, data, ui) are installed. The Docker image uses /opt/rushdesk; an IPM install
/// copies them under the instance's manager directory and records that location here.
ClassMethod Home() As %String
{
    quit $get(^RushDesk.Config("home"),"/opt/rushdesk")
}

ClassMethod PythonPath() As %String
{
    quit ..Home()_"/python"
}

ClassMethod DataDir(name As %String = "") As %String
{
    quit ..Home()_"/data"_$select(name="":"",1:"/"_name)
}

ClassMethod Reset()
{
    kill ^RushDesk.Config
}

/// The "now" every calculation uses, as a database timestamp (YYYY-MM-DD hh:mm:ss).
/// In snapshot mode it is the dataset's moment. In live mode it is the server clock.
/// An explicit override (asOf query parameter) wins over both and is normalised here.
ClassMethod AsOf(override As %String = "") As %String
{
    if override'="" quit ..Normalize(override)
    if ..Get("clock")="live" quit $zdatetime($horolog,3)
    quit ..#SNAPSHOT
}

/// Accepts "2026-12-14" or "2026-12-14 08:00:00" or "2026-12-14T08:00:00". Returns "" when the text is not a date.
ClassMethod Normalize(text As %String) As %String
{
    set text=$translate($zstrip(text,"<>W"),"T"," ")
    if text?4N1"-"2N1"-"2N {
        set text=text_" 00:00:00"
    }
    if text'?4N1"-"2N1"-"2N1" "2N1":"2N1":"2N quit ""
    set h=""
    try {
        set h=$zdatetimeh(text,3,1,,,,,,,"")
    } catch ex {
        set h=""
    }
    if h="" quit ""
    quit text
}

/// Whole days from one timestamp to another (to minus from), ignoring the clock time.
ClassMethod DaysBetween(from As %String, to As %String) As %Integer
{
    quit $piece($zdatetimeh(to,3),",",1)-$piece($zdatetimeh(from,3),",",1)
}

/// Adds whole days to a timestamp.
ClassMethod AddDays(stamp As %String, days As %Integer) As %String
{
    set h=$zdatetimeh(stamp,3)
    quit $zdatetime(($piece(h,",",1)+days)_","_$piece(h,",",2),3)
}

}
