#!/bin/sh
set -eu

if [ -z "${REDIS_PASSWORD:-}" ]; then
    echo "REDIS_PASSWORD must be configured" >&2
    exit 1
fi

case "$REDIS_PASSWORD" in
    *[!A-Za-z0-9_-]*)
        echo "REDIS_PASSWORD must contain only URL-safe letters, digits, '_' or '-'" >&2
        exit 1
        ;;
esac

umask 077
printf 'requirepass %s\n' "$REDIS_PASSWORD" > /tmp/redis-auth.conf
cat /usr/local/etc/redis/redis.conf /tmp/redis-auth.conf > /tmp/redis-server.conf
chown redis:redis /tmp/redis-server.conf
chmod 0400 /tmp/redis-server.conf
if [ "${1:-}" = "redis-server" ]; then
    shift
fi
exec redis-server /tmp/redis-server.conf "$@"
