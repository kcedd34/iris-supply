import os

from sqlglot import Dialects

SECRET_KEY = os.environ["SUPERSET_SECRET_KEY"]
# IRIS limits rows with SELECT TOP n; Superset's SQL parser knows that form from T-SQL.
SQLGLOT_DIALECTS_EXTENSIONS = {"iris": Dialects.TSQL}

# Optional read-only demo: visitors without a login get the Gamma role (no SQL Lab, no editing of other users' work).
if os.environ.get("SUPERSET_PUBLIC_DEMO") == "1":
    PUBLIC_ROLE_LIKE = "Gamma"
