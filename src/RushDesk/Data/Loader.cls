/// Loads the CrunchCo CSV files into the SC_Data tables through the mapping in rushdesk/loader.py.
Class RushDesk.Data.Loader
{

/// Directory the application files are copied to by the installer.
Parameter HOME = "/opt/rushdesk";

/// Loads every dataset file that is not loaded yet. Returns the number of rows per table as a JSON object.
ClassMethod Run(directory As %String = "", only As %String = "") As %DynamicObject
{
    set:directory="" directory=..#HOME_"/data/dataset"
    set result={}
    set counts=..LoadPython(directory, only)
    set iter=counts.%GetIterator()
    while iter.%GetNext(.table, .rows) { do result.%Set(table, rows) }
    quit result
}

/// Loads data/extended into the objects created by RushDesk.Install.Model.
ClassMethod RunExtended(directory As %String = "") As %DynamicObject [ Language = python ]
{
    import sys
    import iris
    sys.path.insert(0, "/opt/rushdesk/python")
    from rushdesk import loader
    directory = directory or "/opt/rushdesk/data/extended"
    counts = loader.load_all(directory, lambda sql, *args: iris.sql.exec(sql, *args), None, loader.EXTENDED_SPECS)
    result = iris.cls("%DynamicObject")._New()
    for table, rows in counts.items():
        result._Set(table, rows)
    return result
}

/// Deletes every loaded row, children first.
ClassMethod Clear() [ Language = python ]
{
    import sys
    import iris
    sys.path.insert(0, "/opt/rushdesk/python")
    from rushdesk import loader
    loader.clear_all(lambda sql, *args: iris.sql.exec(sql, *args))
}

ClassMethod LoadPython(directory As %String, only As %String) As %DynamicObject [ Language = python ]
{
    import sys
    import iris
    sys.path.insert(0, "/opt/rushdesk/python")
    from rushdesk import loader
    tables = set(only.split(",")) if only else None
    counts = loader.load_all(directory, lambda sql, *args: iris.sql.exec(sql, *args), tables)
    result = iris.cls("%DynamicObject")._New()
    for table, rows in counts.items():
        result._Set(table, rows)
    return result
}

}
