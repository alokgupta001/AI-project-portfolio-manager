# syntax=docker/dockerfile:1
ARG PYTHON_IMAGE=python:3.12-slim-bookworm@sha256:54c85f3c47607a77f32adec749d3c81d1348bf25833671f512b26a9b6d778cb3
ARG NODE_IMAGE=node:24-bookworm-slim@sha256:0e0ff40c39bc087845bfb27465a0df4ea419520094bc35842ff83dd8cbe6f9b6
ARG POSTGRES_IMAGE=postgres:18-bookworm@sha256:d010eedf02d9fddccef1645e12d6ea4154b2b412606e130bc2149740613fcbc0
ARG REDIS_IMAGE=redis:8-bookworm@sha256:af882a19a8c1a631440473ac3442aa399d0c3440a8f2634e74f3e8926d8038a8

FROM ${PYTHON_IMAGE} AS python-build
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN pip install --no-cache-dir uv==0.11.15 \
    && uv sync --frozen --no-dev --no-managed-python

FROM ${NODE_IMAGE} AS web-build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/package.json
COPY packages/contracts/package.json packages/contracts/package.json
RUN npm ci --no-audit --no-fund
COPY apps/web ./apps/web
COPY packages/contracts ./packages/contracts
RUN npm run build

FROM ${REDIS_IMAGE} AS redis-bin

FROM ${POSTGRES_IMAGE}
USER root
WORKDIR /app
COPY infra/document-packages.lock ./infra/document-packages.lock
RUN apt-get update \
    && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
       tini curl util-linux ca-certificates libbz2-1.0 libffi8 libsqlite3-0 \
       libexpat1 liblzma5 libreadline8 libgdbm6 libstdc++6 \
       $(cat infra/document-packages.lock) clamav-daemon clamav-freshclam \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --uid 10001 --create-home ppm \
    && useradd --uid 10002 --no-create-home --shell /usr/sbin/nologin ppmweb
COPY --from=python-build /usr/local/bin/python3.12 /usr/local/bin/python3.12
COPY --from=python-build /usr/local/lib/libpython3.12.so.1.0 /usr/local/lib/libpython3.12.so.1.0
COPY --from=python-build /usr/local/lib/python3.12 /usr/local/lib/python3.12
COPY --from=python-build /app/.venv /app/.venv
COPY --from=redis-bin /usr/local/bin/redis-server /usr/local/bin/redis-cli /usr/local/bin/
COPY --from=web-build /usr/local/bin/node /usr/local/bin/node
COPY --from=web-build /app /app
COPY services ./services
COPY scripts ./scripts
COPY config/model-policy.example.json config/model-policy.cloud.example.json ./config/
COPY alembic.ini ./
COPY --chmod=755 infra/postgres/init.sh /docker-entrypoint-initdb.d/10-ppm.sh
COPY --chmod=755 infra/submission-entrypoint.sh /usr/local/bin/submission-entrypoint
RUN ln -s python3.12 /usr/local/bin/python \
    && ln -s python3.12 /usr/local/bin/python3 \
    && bash -n /usr/local/bin/submission-entrypoint \
    && ldconfig \
    && /app/.venv/bin/python scripts/verify_document_runtime.py \
    && redis-server --version && node --version \
    && chown -R ppmweb:ppmweb /app/apps/web/.next

ENV PATH="/app/.venv/bin:$PATH" \
    PYTHONPATH="/app/services/api:/app/services/worker" \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    API_ORIGIN=http://127.0.0.1:8000 \
    PPM_WEB_ORIGIN=http://localhost:3109 \
    PPM_APP_ENV=demo \
    PPM_MAIL_MODE=local \
    PPM_STORAGE_ROOT=/var/ppm/objects \
    PPM_REDIS_URL=redis://127.0.0.1:6379/0 \
    PGDATA=/var/ppm/postgres/18/docker

EXPOSE 3000
VOLUME ["/var/ppm"]
HEALTHCHECK --interval=10s --timeout=5s --start-period=120s --retries=4 \
  CMD curl -fsS --max-time 4 http://127.0.0.1:3000/api/v1/health/ready > /dev/null || exit 1
ENTRYPOINT ["/usr/bin/tini", "--", "/usr/local/bin/submission-entrypoint"]
STOPSIGNAL SIGTERM

