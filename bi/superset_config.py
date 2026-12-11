import os

from sqlglot import Dialects

SECRET_KEY = os.environ["SUPERSET_SECRET_KEY"]
# IRIS limits rows with SELECT TOP n; Superset's SQL parser knows that form from T-SQL.
SQLGLOT_DIALECTS_EXTENSIONS = {"iris": Dialects.TSQL}
