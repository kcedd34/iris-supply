/// Gives the web application role the SQL privileges it needs on the SCO data model and on RushDesk's own tables.
Class RushDesk.Install.Privileges
{

ClassMethod Run(role As %String = "RushDesk_Runtime") As %Status
{
    set rs=##class(%SQL.Statement).%ExecDirect(,"SELECT TABLE_SCHEMA, TABLE_NAME FROM INFORMATION_SCHEMA.TABLES WHERE (TABLE_SCHEMA %STARTSWITH 'SC_' OR TABLE_SCHEMA = 'RushDesk_Data') AND TABLE_TYPE = 'BASE TABLE'")
    while rs.%Next() {
        set table=rs.%Get("TABLE_SCHEMA")_"."_rs.%Get("TABLE_NAME")
        set grant=##class(%SQL.Statement).%ExecDirect(,"GRANT SELECT, INSERT, UPDATE, DELETE ON "_table_" TO "_role)
        if grant.%SQLCODE<0 quit
    }
    if $get(grant)'="",grant.%SQLCODE<0 quit $$$ERROR($$$GeneralError,"Grant failed on "_table_": "_grant.%Message)
    quit $$$OK
}

}
