#!/usr/bin/env bash
# Build the web app and publish it to the home server.
# Run from Git Bash:  ./deploy/deploy.sh
set -euo pipefail

SERVER="${LACEWOOD_SERVER:-bcauley@192.168.1.205}"
REMOTE_DIR="lacewood"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

cd "$ROOT/app"
rm -rf dist
npx expo export -p web

# Only EXPO_PUBLIC_ values are meant to reach the bundle. Refuse to ship a token.
if [ -f .env.local ]; then
  TOKEN="$(grep -E '^HA_TOKEN=' .env.local | cut -d= -f2- | tr -d '\r' || true)"
  if [ -n "$TOKEN" ] && grep -rqF "$TOKEN" dist; then
    echo "The access token ended up in the build. Not deploying." >&2
    exit 1
  fi
fi

ssh "$SERVER" "mkdir -p $REMOTE_DIR/dist.new"
tar -C dist -cf - . | ssh "$SERVER" "tar -C $REMOTE_DIR/dist.new -xf -"
scp -q "$ROOT/deploy/docker-compose.yml" "$ROOT/deploy/nginx.conf" "$SERVER:$REMOTE_DIR/"
ssh "$SERVER" "cd $REMOTE_DIR && rm -rf dist.old && { [ ! -d dist ] || mv dist dist.old; } && mv dist.new dist && docker compose up -d --force-recreate && rm -rf dist.old"

echo "Deployed: http://192.168.1.205:8090"
