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

}
