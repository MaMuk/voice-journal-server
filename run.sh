#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT_DIR"

mkdir -p data models
chmod u+rwx data models

if [[ ! -f .env ]]; then
  cp .env.example .env
  echo "Created .env from .env.example"
fi

echo "Building image..."
podman build -t voice-journal:latest -f Containerfile .

echo "Stopping existing container if present..."
podman rm -f voice-journal >/dev/null 2>&1 || true

VOLUME_LABEL=""
if command -v getenforce >/dev/null 2>&1; then
  SELINUX_STATE="$(getenforce || true)"
  if [[ "$SELINUX_STATE" != "Disabled" ]]; then
    VOLUME_LABEL=":Z"
  fi
fi

echo "Starting container on http://localhost:3010"
podman run -d \
  --name voice-journal \
  --userns=keep-id \
  --user "$(id -u):$(id -g)" \
  --env-file .env \
  -p 3010:3010 \
  -v "$ROOT_DIR/data:/data${VOLUME_LABEL}" \
  -v "$ROOT_DIR/models:/models${VOLUME_LABEL}" \
  voice-journal:latest

echo "Container started. Logs: podman logs -f voice-journal"
