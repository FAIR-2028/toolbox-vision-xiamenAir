#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
cd "${PROJECT_DIR}"

export TARGET_DEVICE="jetson-xavier-nx"
export ANALYSIS_MODE="yolo"
export YOLO_BACKEND="${YOLO_BACKEND:-auto}"
export YOLO_ENABLE_TRT="${YOLO_ENABLE_TRT:-0}"
export PORT="${PORT:-3002}"

if [ -x "${PROJECT_DIR}/.venv-yolo/bin/python" ]; then
  export YOLO_PYTHON="${PROJECT_DIR}/.venv-yolo/bin/python"
fi

if [ ! -d "${PROJECT_DIR}/.next/standalone" ]; then
  echo "[Jetson] 构建 Next.js standalone 产物..."
  npm run build
fi

echo "[Jetson] 启动机务工具视觉检测服务 (PORT=${PORT}, YOLO_BACKEND=${YOLO_BACKEND})..."
exec node .next/standalone/server.js
