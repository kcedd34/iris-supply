/// Error statistics for the running production: how many errors, warnings and alerts each business host logged,
/// when they happened, and what the most frequent messages say. It answers the idea "Add an error statistics
/// visualizer to the production" (ideas.intersystems.com/ideas/DPI-I-772) for the SCO production.
Class RushDesk.Production.Stats
{

/// Event log types that count as trouble: 1 Assert, 2 Error, 3 Warning, 6 Alert.
Parameter TYPES = "1,2,3,6";

/// The most log rows read for one answer. The log of a busy production can hold millions of rows.
Parameter MAXROWS = 5000;

/// The statistics for the last ``hours`` hours (1 to 2160), as JSON:
/// production {name,state}, window, totals, buckets (per hour up to two days, per day above), items, messages.
ClassMethod Summary(hours As %Integer = 168) As %DynamicObject
{
    set hours=+hours
    set hours=$select(hours<1:168,hours>2160:2160,1:hours)
    set perHour=(hours<=48)
    set out={"hours":(hours),"bucket":($select(perHour:"hour",1:"day"))}
    do ##class(Ens.Director).GetProductionStatus(.name,.state)
    set out.production={"name":($get(name)),"state":($case($get(state),1:"running",2:"stopped",3:"suspended",4:"troubled",:"unknown"))}
    set out.serverTime=$zdatetime($ztimestamp,3,1,0)
    kill item,bucket,message
    set totals={"errors":0,"warnings":0,"alerts":0,"asserts":0,"failedMessages":0,"logged":0}
    set truncated=0,read=0
    set out.problems=[]
    set sql="SELECT TOP "_..#MAXROWS_" TimeLogged, Type, ConfigName, Text FROM Ens_Util.Log "
          _"WHERE Type IN ("_..#TYPES_") AND TimeLogged >= DATEADD('hh',?,GETUTCDATE()) ORDER BY ID DESC"
    set rs=##class(%SQL.Statement).%ExecDirect(,sql,-hours)
    if rs.%SQLCODE<0 do out.problems.%Push("Event log: "_rs.%Message)
    while rs.%Next() {
        set read=read+1
        set when=rs.%GetData(1),type=rs.%GetData(2),host=rs.%GetData(3),text=rs.%GetData(4)
        if host="" set host="(system)"
        set kind=$case(type,2:"errors",3:"warnings",6:"alerts",:"asserts")
        do totals.%Set(kind,totals.%Get(kind)+1)
        set key=$extract(when,1,$select(perHour:13,1:10))
        set bucket(key,kind)=$get(bucket(key,kind))+1
        set item(host,kind)=$get(item(host,kind))+1
        if '$data(item(host,"last")) set item(host,"last")=$extract(when,1,19),item(host,"lastText")=$extract(text,1,240)
        set short=$extract($zstrip($translate(text,$char(10,13)," "),"<>W"),1,160)
        set mkey=type_"|"_short
        set message(mkey)=$get(message(mkey))+1
        if '$data(message(mkey,"last")) set message(mkey,"last")=$extract(when,1,19)
    }
    set truncated=(read'<..#MAXROWS)
    set totals.logged=read
    // Messages that ended in error, per target host.
    set rs=##class(%SQL.Statement).%ExecDirect(,"SELECT TargetConfigName, COUNT(*) FROM Ens.MessageHeader WHERE IsError = 1 AND TimeCreated >= DATEADD('hh',?,GETUTCDATE()) GROUP BY TargetConfigName",-hours)
    if rs.%SQLCODE<0 do out.problems.%Push("Message headers: "_rs.%Message)
    while rs.%Next() {
        set host=rs.%GetData(1),n=rs.%GetData(2)
        set item("~failed",$zconvert(host,"U"))=n
        set totals.failedMessages=totals.failedMessages+n
    }
    // Every configured host, so quiet ones show up with zero.
    set items=[]
    set rs=##class(%SQL.Statement).%ExecDirect(,"SELECT Name, ClassName, Enabled, Category FROM Ens_Config.Item WHERE Production = ?",$get(name))
    if rs.%SQLCODE<0 do out.problems.%Push("Production items: "_rs.%Message)
    while rs.%Next() {
        set host=rs.%Get("Name")
        set row={"name":(host),"className":(rs.%Get("ClassName")),"enabled":(''rs.%Get("Enabled")),"category":(rs.%Get("Category")),
                 "errors":(+$get(item(host,"errors"))),"warnings":(+$get(item(host,"warnings"))),"alerts":(+$get(item(host,"alerts"))),
                 "failedMessages":(+$get(item("~failed",$zconvert(host,"U")))),"lastEvent":($get(item(host,"last"))),"lastText":($get(item(host,"lastText")))}
        do items.%Push(row)
        kill item(host)
    }
    // Hosts that logged under a name the production no longer lists (stopped or removed).
    set host=""
    for { set host=$order(item(host)) quit:host=""  continue:$extract(host)="~"
        do items.%Push({"name":(host),"className":"","enabled":false,"category":"",
                 "errors":(+$get(item(host,"errors"))),"warnings":(+$get(item(host,"warnings"))),"alerts":(+$get(item(host,"alerts"))),
                 "failedMessages":0,"lastEvent":($get(item(host,"last"))),"lastText":($get(item(host,"lastText")))})
    }
    set out.items=..Sort(items)
    set buckets=[]
    set key=""
    for { set key=$order(bucket(key)) quit:key=""
        do buckets.%Push({"t":(key),"errors":(+$get(bucket(key,"errors"))),"warnings":(+$get(bucket(key,"warnings"))),"alerts":(+$get(bucket(key,"alerts")))})
    }
    set out.buckets=buckets
    set out.messages=..TopMessages(.message)
    set out.totals=totals
    set out.truncated=truncated
    set out.note="Counts come from the event log of the production (Ens_Util.Log, UTC) and the message headers that ended in error."
    quit out
}

/// Items with the most trouble first; quiet items keep their configured order.
ClassMethod Sort(items As %DynamicArray) As %DynamicArray [ Private ]
{
    kill rank
    set i=0
    set iter=items.%GetIterator()
    while iter.%GetNext(,.row) {
        set score=row.errors*1000000+(row.alerts*10000)+(row.failedMessages*100)+row.warnings
        set rank(-score,$increment(i))=row
    }
    set sorted=[]
    set s=""
    for { set s=$order(rank(s)) quit:s=""
        set n=""
        for { set n=$order(rank(s,n),1,row) quit:n=""  do sorted.%Push(row) }
    }
    quit sorted
}

ClassMethod TopMessages(ByRef message) As %DynamicArray [ Private ]
{
    kill rank
    set key=""
    for { set key=$order(message(key)) quit:key=""
        set rank(-message(key),key)=""
    }
    set top=[]
    set n="",count=0
    for { set n=$order(rank(n)) quit:n=""  quit:count>=8
        set key=""
        for { set key=$order(rank(n,key)) quit:key=""  quit:count>=8
            set count=count+1
            do top.%Push({"type":($case(+$piece(key,"|"),2:"Error",3:"Warning",6:"Alert",:"Assert")),"text":($piece(key,"|",2,*)),"count":(-n),"last":($get(message(key,"last")))})
        }
    }
    quit top
}

}
