#!/usr/bin/env bash
# Start a local Redis for development on port 6393 if it is not running.
# Alternative with Docker: docker run -d -p 6393:6379 redis:7
set -euo pipefail
PORT="${REDIS_PORT:-6393}"
DIR="$(cd "$(dirname "$0")/.." && pwd)/.data/redis"
mkdir -p "$DIR"

if redis-cli -p "$PORT" ping >/dev/null 2>&1; then
  echo "Redis is already running on port $PORT."
  exit 0
fi

redis-server --port "$PORT" --daemonize yes --save '' --appendonly no \
  --dir "$DIR" --logfile "$DIR/redis.log" --pidfile "$DIR/redis.pid"

for _ in $(seq 1 50); do
  if redis-cli -p "$PORT" ping >/dev/null 2>&1; then
    echo "Redis started on port $PORT."
    exit 0
  fi
  sleep 0.1
done
echo "Redis did not start. See $DIR/redis.log" >&2
exit 1
