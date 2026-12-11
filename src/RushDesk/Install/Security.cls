/// Account settings for the SCO administrator users.
Class RushDesk.Install.Security
{

/// Local development defaults: the SCO accounts keep their documented password and do not ask for a change.
ClassMethod Relax() As %Status
{
    new $namespace
    set $namespace="%SYS"
    set props("ChangePassword")=0
    set props("PasswordNeverExpires")=1
    set st=##class(Security.Users).Modify("SuperUser",.props)
    quit st
}

/// Sets the password of the SCO administrator accounts from the SCO_ADMIN_PASSWORD environment variable.
ClassMethod FromEnvironment() As %Status
{
    new $namespace
    set $namespace="%SYS"
    set password=$system.Util.GetEnviron("SCO_ADMIN_PASSWORD")
    if password="" quit $$$OK
    set props("Password")=password
    set props("ChangePassword")=0
    set props("PasswordNeverExpires")=1
    for user="SuperUser","_SYSTEM","Admin" {
        if ##class(Security.Users).Exists(user) set st=##class(Security.Users).Modify(user,.props)
    }
    quit $$$OK
}

}
