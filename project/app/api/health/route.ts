import { existsSync } from 'node:fs';
import { getRuntimeMetrics } from '../../../lib/runtime-metrics';

export function GET() {
  const configured = Boolean(
    process.env.VISION_MODEL_BASE_URL &&
      process.env.VISION_MODEL_API_KEY &&
      process.env.VISION_MODEL_NAME,
  );
  const metrics = getRuntimeMetrics();
  const isJetson = existsSync('/etc/nv_tegra_release') || (process.env.TARGET_DEVICE || '').toLowerCase().includes('jetson');

  return Response.json({
    ok: true,
    mode: process.env.ANALYSIS_MODE || 'yolo',
    backend: process.env.YOLO_BACKEND || 'auto',
    model: configured ? process.env.VISION_MODEL_NAME : 'empty-slot-yolo11n.onnx',
    visionModelConfigured: configured,
    executionProvider: metrics.lastExecutionProvider,
    lastInferenceMs: metrics.lastInferenceMs,
    uptimeSec: Math.round(process.uptime()),
    deviceTarget: isJetson ? 'Jetson Xavier NX' : 'Local Host',
  });
}
