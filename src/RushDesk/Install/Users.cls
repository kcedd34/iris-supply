/// The accounts that may sign in to RushDesk. The demo accounts are created on the first install and never overwritten.
Class RushDesk.Install.Users
{

/// Creates the demo accounts when there is no account yet.
ClassMethod Seed() As %String
{
    quit ##class(RushDesk.API.Service).Auth("seed")
}

/// Creates an account or changes its password and role. Role is "manager" (can change things) or "viewer" (read only).
/// Example: do ##class(RushDesk.Install.Users).Set("sam","a good password","manager")
ClassMethod Set(name As %String, password As %String, role As %String = "viewer") As %String
{
    quit ##class(RushDesk.API.Service).Auth("setuser",{"name":(name),"password":(password),"role":(role)}.%ToJSON())
}

}
