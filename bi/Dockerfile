# Apache Superset with the InterSystems IRIS dialect, to build interactive reports on the SCO tables.
FROM apache/superset:5.0.0
USER root
RUN uv pip install --python /app/.venv/bin/python --no-cache "sqlalchemy-iris[intersystems]==0.16.0"
USER superset
COPY --chown=superset:superset iris_engine_spec.py /app/superset/db_engine_specs/iris.py
COPY --chown=superset:superset superset_config.py /app/pythonpath/superset_config.py
COPY --chown=superset:superset init.sh provision.py public_demo.py /app/rushdesk/
CMD ["bash", "/app/rushdesk/init.sh"]
