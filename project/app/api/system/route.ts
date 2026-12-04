import { existsSync } from 'node:fs';
import os from 'node:os';
import { getStoreStats } from '../../../lib/inspection-store';
import { getRuntimeMetrics } from '../../../lib/runtime-metrics';

export const runtime = 'nodejs';

export async function GET() {
  const metrics = getRuntimeMetrics();
  const storeStats = await getStoreStats();
  const isJetsonHardware = existsSync('/etc/nv_tegra_release') || (process.env.TARGET_DEVICE || '').toLowerCase().includes('jetson');

  return Response.json({
    ok: true,
    serviceName: 'Toolbox Vision 机务工具视觉检测系统',
    environment: process.env.NODE_ENV || 'development',
    device: {
      target: isJetsonHardware ? 'Jetson Xavier NX' : `本地工作站 (${os.platform()}/${os.arch()})`,
      jetsonDetected: existsSync('/etc/nv_tegra_release'),
      jetsonMode: isJetsonHardware,
      hostname: os.hostname(),
      cpus: os.cpus().length,
      totalMemMb: Math.round(os.totalmem() / 1024 / 1024),
    },
    model: {
      name: metrics.lastModel,
      version: 'YOLO11n-v1.0 (两套混合工具箱统一空槽检测架构)',
      backend: process.env.YOLO_BACKEND || 'auto',
      executionProvider: metrics.lastExecutionProvider || '待首次推理确认',
      inputSize: 960,
    },
    runtime: {
      nodeVersion: process.version,
      uptimeSec: Math.round(process.uptime()),
      lastInferenceMs: metrics.lastInferenceMs,
      lastAnalyzedAt: metrics.lastAnalyzedAt,
      totalAnalyses: metrics.totalAnalyses,
    },
    records: storeStats,
  });
}
