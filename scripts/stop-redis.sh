#!/usr/bin/env bash
# Stop the development Redis that dev-redis.sh started (port 6393 only).
set -euo pipefail
PORT="${REDIS_PORT:-6393}"
if redis-cli -p "$PORT" shutdown nosave >/dev/null 2>&1; then
  echo "Redis on port $PORT stopped."
else
  echo "Redis on port $PORT was not running."
fi
