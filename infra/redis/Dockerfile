ARG REDIS_BASE_IMAGE=redis:7-alpine
FROM ${REDIS_BASE_IMAGE}

COPY redis-entrypoint.sh /usr/local/bin/api-sentinel-redis-entrypoint.sh
RUN chmod 0555 /usr/local/bin/api-sentinel-redis-entrypoint.sh

ENTRYPOINT ["/usr/local/bin/api-sentinel-redis-entrypoint.sh"]
CMD ["redis-server"]
