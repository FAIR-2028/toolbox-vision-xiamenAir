import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { QualityCheckResult } from './quality-hook';
import type { RfidSnapshot } from './rfid';

export type AlertStatus = 'pending' | 'confirmed' | 'false_positive' | 'resolved';

export type UnifiedAlert = {
  id: string;
  source: 'vision' | 'rfid';
  level: 'high' | 'medium' | 'low';
  title: string;
  toolName: string;
  detail: string;
  createdAt: string;
  slotId?: string;
  tagId?: string;
  confidence?: number;
  status: AlertStatus;
  handler?: string;
  handledAt?: string;
  note?: string;
};

export type InspectionMissingSlot = {
  id: string;
  classId: string;
  label: string;
  confidence: number;
  bbox: { x1: number; y1: number; x2: number; y2: number };
};

export type InspectionRecord = {
  id: string;
  requestId: string;
  taskCode: string;
  toolboxId: string;
  toolboxLabel: string;
  createdAt: string;
  inspector: {
    name: string;
    employeeId: string;
    shift: string;
  };
  imageInfo: {
    fileName: string;
    width: number;
    height: number;
    sizeBytes: number;
    previewDataUrl?: string;
  };
  qualityCheck: QualityCheckResult;
  visionResult: {
    mode: string;
    provider: string;
    backend?: string;
    executionProvider?: string;
    model: string;
    status: string;
    timings?: Record<string, number>;
    missingSlots: InspectionMissingSlot[];
  };
  rfidSnapshot: RfidSnapshot;
  alerts: UnifiedAlert[];
  overallStatus: 'normal' | 'alert_pending' | 'confirmed' | 'needs_retake';
  confirmedBy?: string;
  confirmedAt?: string;
  summaryNote?: string;
};

const MAX_RECORDS = 150;
const MAX_PREVIEW_RECORDS = 40;
let writeQueue: Promise<unknown> = Promise.resolve();

function projectRoot() {
  const cwd = process.cwd();
  return process.env.YOLO_PROJECT_ROOT || (/[\\/]\.next[\\/]standalone$/i.test(cwd) ? cwd.replace(/[\\/]\.next[\\/]standalone$/i, '') : cwd);
}

function storePath() {
  return process.env.INSPECTION_STORE_PATH || path.join(projectRoot(), 'data', 'runtime', 'inspections.json');
}

async function readRecordsUnlocked(): Promise<InspectionRecord[]> {
  try {
    const raw = await readFile(storePath(), 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeRecordsUnlocked(records: InspectionRecord[]): Promise<void> {
  const file = storePath();
  await mkdir(path.dirname(file), { recursive: true });
  const trimmed = records.slice(0, MAX_RECORDS).map((record, index) => {
    if (index < MAX_PREVIEW_RECORDS) return record;
    if (!record.imageInfo?.previewDataUrl) return record;
    return {
      ...record,
      imageInfo: {
        ...record.imageInfo,
        previewDataUrl: undefined,
      },
    };
  });
  await writeFile(file, JSON.stringify(trimmed, null, 2), 'utf8');
}

function enqueue<T>(fn: () => Promise<T>): Promise<T> {
  const next = writeQueue.then(fn, fn);
  writeQueue = next.catch(() => undefined);
  return next;
}

export function buildUnifiedAlerts(input: {
  createdAt: string;
  missingSlots: InspectionMissingSlot[];
  rfidSnapshot: RfidSnapshot;
}): UnifiedAlert[] {
  const visionAlerts: UnifiedAlert[] = input.missingSlots.map((slot, idx) => ({
    id: `ALT-V-${idx + 1}`,
    source: 'vision',
    level: slot.confidence >= 0.65 ? 'high' : 'medium',
    title: `视觉空槽告警 #${idx + 1}`,
    toolName: slot.label || '小工具空槽候选',
    detail: `置信度 ${Math.round(slot.confidence * 100)}% · 坐标 (${Math.round(slot.bbox.x1)}, ${Math.round(slot.bbox.y1)})-(${Math.round(slot.bbox.x2)}, ${Math.round(slot.bbox.y2)})`,
    createdAt: input.createdAt,
    slotId: slot.id,
    confidence: slot.confidence,
    status: 'pending',
  }));

  const rfidAlerts: UnifiedAlert[] = input.rfidSnapshot.tags
    .filter((tag) => tag.status !== 'present')
    .map((tag, idx) => ({
      id: `ALT-R-${idx + 1}`,
      source: 'rfid',
      level: tag.status === 'missing' ? 'high' : 'medium',
      title: tag.status === 'missing' ? 'RFID 大工具离位' : 'RFID 读取异常',
      toolName: tag.toolName,
      detail: tag.status === 'missing'
        ? `标签 ${tag.tagId} 未响应，判定工具离位`
        : `标签 ${tag.tagId} 信号异常 (RSSI ${tag.rssi ?? '--'} dBm)`,
      createdAt: input.createdAt,
      tagId: tag.tagId,
      status: 'pending',
    }));

  return [...visionAlerts, ...rfidAlerts];
}

export function computeOverallStatus(
  qualityStatus: string,
  alerts: UnifiedAlert[],
): InspectionRecord['overallStatus'] {
  if (qualityStatus === 'needs_retake') return 'needs_retake';
  if (alerts.length === 0) return 'normal';
  const hasPending = alerts.some((a) => a.status === 'pending');
  return hasPending ? 'alert_pending' : 'confirmed';
}

export async function listInspections(filters?: {
  status?: string;
  inspector?: string;
  q?: string;
  limit?: number;
}): Promise<InspectionRecord[]> {
  const records = await readRecordsUnlocked();
  const q = filters?.q?.trim().toLowerCase();
  const inspector = filters?.inspector?.trim().toLowerCase();
  const status = filters?.status?.trim();

  const filtered = records.filter((rec) => {
    if (status && status !== 'all' && rec.overallStatus !== status) return false;
    if (inspector && !rec.inspector.name.toLowerCase().includes(inspector) && !rec.inspector.employeeId.toLowerCase().includes(inspector)) {
      return false;
    }
    if (q) {
      const haystack = [
        rec.id,
        rec.taskCode,
        rec.toolboxLabel,
        rec.inspector.name,
        rec.inspector.employeeId,
        rec.imageInfo.fileName,
        ...rec.alerts.map((a) => `${a.title} ${a.toolName}`),
      ].join(' ').toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });

  const limit = Math.min(Math.max(filters?.limit || 50, 1), MAX_RECORDS);
  return filtered.slice(0, limit);
}

export async function getInspectionById(id: string): Promise<InspectionRecord | null> {
  const records = await readRecordsUnlocked();
  return records.find((r) => r.id === id) ?? null;
}

export async function saveInspection(record: InspectionRecord): Promise<InspectionRecord> {
  return enqueue(async () => {
    const records = await readRecordsUnlocked();
    const index = records.findIndex((r) => r.id === record.id);
    if (index >= 0) {
      records[index] = record;
    } else {
      records.unshift(record);
    }
    await writeRecordsUnlocked(records);
    return record;
  });
}

export async function updateInspectionAlert(input: {
  inspectionId: string;
  alertId?: string;
  action: 'confirm' | 'false_positive' | 'resolve' | 'confirm_all';
  handler: string;
  note?: string;
}): Promise<InspectionRecord | null> {
  return enqueue(async () => {
    const records = await readRecordsUnlocked();
    const record = records.find((r) => r.id === input.inspectionId);
    if (!record) return null;

    const now = new Date().toISOString();
    const nextStatus: AlertStatus = input.action === 'false_positive'
      ? 'false_positive'
      : input.action === 'resolve'
        ? 'resolved'
        : 'confirmed';

    record.alerts = record.alerts.map((alert) => {
      if (input.action === 'confirm_all') {
        if (alert.status !== 'pending') return alert;
        return {
          ...alert,
          status: 'confirmed',
          handler: input.handler,
          handledAt: now,
          note: input.note || alert.note || '现场一键确认',
        };
      }
      if (alert.id === input.alertId) {
        return {
          ...alert,
          status: nextStatus,
          handler: input.handler,
          handledAt: now,
          note: input.note ?? alert.note,
        };
      }
      return alert;
    });

    record.overallStatus = computeOverallStatus(record.qualityCheck.status, record.alerts);
    if (record.overallStatus === 'confirmed' || record.overallStatus === 'normal') {
      record.confirmedBy = input.handler;
      record.confirmedAt = now;
      if (input.note) record.summaryNote = input.note;
    }

    await writeRecordsUnlocked(records);
    return record;
  });
}

export async function getStoreStats() {
  const records = await readRecordsUnlocked();
  let pendingAlerts = 0;
  for (const rec of records) {
    pendingAlerts += rec.alerts.filter((a) => a.status === 'pending').length;
  }
  return {
    totalInspections: records.length,
    pendingAlerts,
  };
}
