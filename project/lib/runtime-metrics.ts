export type RuntimeMetrics = {
  lastInferenceMs: number | null;
  lastExecutionProvider: string | null;
  lastBackend: string | null;
  lastModel: string;
  lastAnalyzedAt: string | null;
  totalAnalyses: number;
};

const metrics: RuntimeMetrics = {
  lastInferenceMs: null,
  lastExecutionProvider: null,
  lastBackend: null,
  lastModel: 'empty-slot-yolo11n.onnx',
  lastAnalyzedAt: null,
  totalAnalyses: 0,
};

export function recordInferenceMetrics(input: {
  inferenceMs?: number;
  executionProvider?: string;
  backend?: string;
  model?: string;
}) {
  if (typeof input.inferenceMs === 'number' && Number.isFinite(input.inferenceMs)) {
    metrics.lastInferenceMs = Math.round(input.inferenceMs);
  }
  if (input.executionProvider) metrics.lastExecutionProvider = input.executionProvider;
  if (input.backend) metrics.lastBackend = input.backend;
  if (input.model) metrics.lastModel = input.model;
  metrics.lastAnalyzedAt = new Date().toISOString();
  metrics.totalAnalyses += 1;
}

export function getRuntimeMetrics(): RuntimeMetrics {
  return { ...metrics };
}
