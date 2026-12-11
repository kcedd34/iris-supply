# RushDesk on InterSystems Supply Chain Orchestrator Community Edition.
# docker compose up -d --build   builds the user interface, installs the application into SCO and starts everything.

ARG SCO_IMAGE=containers.intersystems.com/intersystems/supplychainorchestrator-community:2026.1-1.7.3

# ---- user interface -------------------------------------------------------------------------------
FROM node:22-alpine AS ui
WORKDIR /ui
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

# ---- SCO with RushDesk installed ------------------------------------------------------------------
FROM ${SCO_IMAGE}
USER root
RUN mkdir -p /opt/rushdesk /external && chown -R irisowner:irisowner /opt/rushdesk /external
USER irisowner
WORKDIR /opt/rushdesk

COPY --chown=irisowner:irisowner src /opt/rushdesk/src
COPY --chown=irisowner:irisowner data /opt/rushdesk/data
COPY --chown=irisowner:irisowner docker/install.sh docker/start.sh /opt/rushdesk/docker/
COPY --chown=irisowner:irisowner --from=ui /ui/dist /opt/rushdesk/ui
RUN ln -s /opt/rushdesk/src/python /opt/rushdesk/python && chmod +x /opt/rushdesk/docker/*.sh \
 && /opt/rushdesk/docker/install.sh

# The durable volume holds the instance after the first start, so data survives a rebuild of the container.
ENV ISC_DATA_DIRECTORY=/external/dur
EXPOSE 1972 52773

HEALTHCHECK --interval=15s --timeout=5s --start-period=120s --retries=8 \
  CMD curl -sf http://localhost:52773/api/rushdesk/v1/health > /dev/null || exit 1

CMD ["-a", "/opt/rushdesk/docker/start.sh"]
