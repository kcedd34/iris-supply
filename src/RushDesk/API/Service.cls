/// Calls the Python query layer. Everything the REST routes answer comes through here.
Class RushDesk.API.Service
{

/// Runs a named query and returns its JSON text. params is a JSON object.
ClassMethod Call(name As %String, params As %String = "{}", asOf As %String = "") As %String [ Language = python ]
{
    import sys
    import iris
    sys.path.insert(0, iris.cls("RushDesk.Config").PythonPath())
    from rushdesk import reloader, runtime
    reloader.refresh()
    return runtime.call(name, params, str(iris.cls("RushDesk.Config").AsOf(asOf)))
}

/// One sign-in step (config, login, me, check, seed, setuser). Returns {"status":n,"body":{...}} as JSON text.
ClassMethod Auth(action As %String, params As %String = "{}") As %String [ Language = python ]
{
    import sys
    import iris
    sys.path.insert(0, iris.cls("RushDesk.Config").PythonPath())
    from rushdesk import reloader, runtime
    reloader.refresh()
    return runtime.auth_call(action, params)
}

/// One activity-log step (snapshot, record, list). Returns {"status":n,"body":{...}} as JSON text.
ClassMethod Activity(action As %String, params As %String = "{}") As %String [ Language = python ]
{
    import sys
    import iris
    sys.path.insert(0, iris.cls("RushDesk.Config").PythonPath())
    from rushdesk import reloader, runtime
    reloader.refresh()
    return runtime.activity_call(action, params)
}

}
