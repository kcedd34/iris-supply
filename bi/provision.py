"""Creates the IRIS connection, datasets, charts and the supplier call-list dashboard in Superset. Safe to run again."""
import json
import os

from superset.app import create_app

URI = os.environ.get("IRIS_URI", "iris://SuperUser:SYS@sco:1972/SC")

# Friendly SQL views created by the RushDesk installer (RushDesk.Install.Views).
DATASETS = {"supplier_deliveries": "SupplierDeliveries", "supplier_contacts": "SupplierContacts", "inventory_lots": "InventoryLots"}
SCHEMA = "RushDesk_BI"


def metric(label, sql):
    return {"expressionType": "SQL", "sqlExpression": sql, "label": label}


def main():
    app = create_app()
    with app.app_context():
        from superset import db
        from superset.connectors.sqla.models import SqlaTable
        from superset.models.core import Database
        from superset.models.dashboard import Dashboard
        from superset.models.slice import Slice

        database = db.session.query(Database).filter_by(database_name="CrunchCo on SCO").one_or_none()
        if database is None:
            database = Database(database_name="CrunchCo on SCO", sqlalchemy_uri=URI,
                                extra=json.dumps({"engine_params": {"poolclass": "sqlalchemy.pool.NullPool"}}))
            db.session.add(database)
            db.session.commit()

        tables = {}
        for name, view in DATASETS.items():
            table = db.session.query(SqlaTable).filter_by(table_name=view, database_id=database.id).one_or_none()
            if table is None:
                table = SqlaTable(table_name=view, database=database, schema=SCHEMA)
                db.session.add(table)
                db.session.commit()
            table.fetch_metadata()
            db.session.commit()
            tables[name] = table

        def chart(name, viz, table, params):
            found = db.session.query(Slice).filter_by(slice_name=name).one_or_none()
            if found is not None:
                db.session.delete(found)
                db.session.commit()
            full = {"viz_type": viz, "datasource": f"{table.id}__table", **params}
            sl = Slice(slice_name=name, viz_type=viz, datasource_type="table", datasource_id=table.id, params=json.dumps(full))
            db.session.add(sl)
            db.session.commit()
            return sl

        ontime = metric("On time %", "ROUND(100.0 * SUM(on_time) / COUNT(*), 1)")
        deliveries = tables["supplier_deliveries"]
        slices = [
            chart("On-time rate by supplier", "echarts_timeseries_bar", deliveries,
                  {"x_axis": "supplier", "metrics": [ontime], "groupby": [], "orientation": "vertical",
                   "row_limit": 100, "y_axis_format": ",.1f", "color_scheme": "supersetColors"}),
            chart("Late deliveries to chase", "table", deliveries,
                  {"query_mode": "raw", "all_columns": ["supplier", "shipment", "requested", "delivered", "days_late", "order_value"],
                   "adhoc_filters": [{"expressionType": "SQL", "sqlExpression": "on_time = 0", "clause": "WHERE"}],
                   "order_by_cols": [json.dumps(["days_late", False])], "row_limit": 200, "page_length": 10}),
            chart("Late deliveries by supplier", "echarts_timeseries_bar", deliveries,
                  {"x_axis": "supplier", "metrics": [metric("Late deliveries", "SUM(1 - on_time)")], "groupby": [],
                   "orientation": "horizontal", "row_limit": 20}),
            chart("Who to call", "table", tables["supplier_contacts"],
                  {"query_mode": "raw", "all_columns": ["supplier", "contact", "contact_role", "phone", "email"], "row_limit": 50}),
            chart("Stock by zone", "echarts_timeseries_bar", tables["inventory_lots"],
                  {"x_axis": "zone", "metrics": [metric("Units", "SUM(quantity)")], "groupby": ["family"], "stack": True,
                   "orientation": "vertical", "row_limit": 200}),
        ]

        position = {
            "DASHBOARD_VERSION_KEY": "v2",
            "ROOT_ID": {"type": "ROOT", "id": "ROOT_ID", "children": ["GRID_ID"]},
            "GRID_ID": {"type": "GRID", "id": "GRID_ID", "children": ["ROW-1", "ROW-2", "ROW-3"], "parents": ["ROOT_ID"]},
            "HEADER_ID": {"id": "HEADER_ID", "type": "HEADER", "meta": {"text": "Supplier call list"}},
        }
        layout = [("ROW-1", [slices[0], slices[2]]), ("ROW-2", [slices[1], slices[3]]), ("ROW-3", [slices[4]])]
        for row, members in layout:
            position[row] = {"type": "ROW", "id": row, "children": [f"CHART-{s.id}" for s in members],
                             "parents": ["ROOT_ID", "GRID_ID"], "meta": {"background": "BACKGROUND_TRANSPARENT"}}
            for s in members:
                position[f"CHART-{s.id}"] = {"type": "CHART", "id": f"CHART-{s.id}", "children": [],
                                             "parents": ["ROOT_ID", "GRID_ID", row],
                                             "meta": {"width": 12 // len(members), "height": 50, "chartId": s.id, "sliceName": s.slice_name}}

        supplier_filter = {
            "id": "NATIVE_FILTER-supplier", "name": "Supplier", "filterType": "filter_select", "type": "NATIVE_FILTER",
            "description": "Pick a supplier to see its late deliveries and its contact",
            "targets": [{"column": {"name": "supplier"}, "datasetId": deliveries.id}],
            "controlValues": {"enableEmptyFilter": False, "defaultToFirstItem": False, "multiSelect": True,
                              "searchAllOptions": False, "inverseSelection": False},
            "defaultDataMask": {"extraFormData": {}, "filterState": {}, "ownState": {}},
            "cascadeParentIds": [], "scope": {"rootPath": ["ROOT_ID"], "excluded": []},
        }
        dash = db.session.query(Dashboard).filter_by(slug="supplier-call-list").one_or_none()
        if dash is None:
            dash = Dashboard(dashboard_title="Supplier call list", slug="supplier-call-list", published=True)
            db.session.add(dash)
        dash.slices = slices
        dash.position_json = json.dumps(position)
        dash.json_metadata = json.dumps({"native_filter_configuration": [supplier_filter], "color_scheme": "supersetColors"})
        db.session.commit()
        print("Superset ready: dashboard 'Supplier call list'")


if __name__ == "__main__":
    main()
