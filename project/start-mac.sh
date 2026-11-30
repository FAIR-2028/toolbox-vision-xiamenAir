#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "${SCRIPT_DIR}"

export PORT="${PORT:-3002}"
export YOLO_BACKEND="${YOLO_BACKEND:-cpu}"
export YOLO_PYTHON="${YOLO_PYTHON:-$HOME/.toolbox-venv-yolo/bin/python}"

echo "启动 Toolbox Vision 服务：http://127.0.0.1:${PORT}/inspection.html"
exec node .next/standalone/server.js
