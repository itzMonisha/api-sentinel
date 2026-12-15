ARG QDRANT_BASE_IMAGE=qdrant/qdrant:v1.13.6
FROM ${QDRANT_BASE_IMAGE}

USER root

RUN apt-get update \
    && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/* \
    && addgroup --system --gid 10001 qdrant \
    && adduser --system --uid 10001 --ingroup qdrant qdrant \
    && mkdir -p /qdrant/storage /qdrant/snapshots \
    && chown -R qdrant:qdrant /qdrant

USER 10001:10001

HEALTHCHECK --interval=10s --timeout=3s --start-period=15s --retries=5 \
    CMD curl -fsS http://localhost:6333/healthz || exit 1
