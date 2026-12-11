"""Superset engine specification for InterSystems IRIS. Rows are limited with SELECT TOP n, which sqlglot writes for T-SQL."""
from superset.db_engine_specs.base import BaseEngineSpec


class IrisEngineSpec(BaseEngineSpec):
    engine = "iris"
    engine_name = "InterSystems IRIS"
    allows_joins = True
    allows_subqueries = True
    _time_grain_expressions = {None: "{col}"}
