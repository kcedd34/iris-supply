/// IRIS BI table of the errors, warnings and alerts each production host has logged. It is the dashboard
/// counterpart of RushDesk.Production.Stats and is placed on the RushDesk warehouse dashboard.
Class RushDesk.Production.ErrorsKpi Extends %DeepSee.KPI
{

XData KPI [ XMLNamespace = "http://www.intersystems.com/deepsee/kpi" ]
{
<kpi xmlns="http://www.intersystems.com/deepsee/kpi" name="RushDesk Production Errors" displayName="Production errors by host" sourceType="sql"
  sql="SELECT %EXACT(ConfigName), SUM(CASE WHEN Type = 2 THEN 1 ELSE 0 END) AS Errors, SUM(CASE WHEN Type = 3 THEN 1 ELSE 0 END) AS Warnings, SUM(CASE WHEN Type = 6 THEN 1 ELSE 0 END) AS Alerts FROM Ens_Util.Log WHERE Type IN (2, 3, 6) AND ConfigName IS NOT NULL GROUP BY %EXACT(ConfigName) ORDER BY 2 DESC, 3 DESC"
  caption="Production errors by host">
<property name="Errors" columnNo="2" displayName="Errors"/>
<property name="Warnings" columnNo="3" displayName="Warnings"/>
<property name="Alerts" columnNo="4" displayName="Alerts"/>
</kpi>
}

}
