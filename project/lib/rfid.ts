import rfidConfig from '../config/rfid_scenarios.json';

export type RfidTagStatus = 'present' | 'missing' | 'read_error';

export type RfidTagState = {
  tagId: string;
  toolName: string;
  category: string;
  expectedCount: number;
  observedCount: number;
  status: RfidTagStatus;
  rssi: number | null;
  updatedAt: string;
};

export type RfidSnapshot = {
  reader: typeof rfidConfig.reader;
  scenarioId: string;
  scenarioLabel: string;
  description: string;
  readerStatus: 'online' | 'error';
  updatedAt: string;
  tags: RfidTagState[];
};

let activeScenarioId = rfidConfig.scenarios[0].scenarioId;
const tagOverrides = new Map<string, RfidTagStatus>();

export function listRfidScenarios() {
  return rfidConfig.scenarios.map((s) => ({
    scenarioId: s.scenarioId,
    label: s.label,
    description: s.description,
    readerStatus: s.readerStatus,
    anomalyCount: s.tags.filter((t) => t.status !== 'present').length,
  }));
}

export function setRfidScenario(scenarioId: string) {
  const found = rfidConfig.scenarios.find((s) => s.scenarioId === scenarioId);
  if (!found) {
    throw new Error('UNKNOWN_RFID_SCENARIO');
  }
  activeScenarioId = found.scenarioId;
  tagOverrides.clear();
  return getCurrentRfidSnapshot();
}

export function setRfidTagStatus(tagId: string, status: RfidTagStatus) {
  const scenario = rfidConfig.scenarios.find((s) => s.scenarioId === activeScenarioId) ?? rfidConfig.scenarios[0];
  const exists = scenario.tags.some((t) => t.tagId === tagId);
  if (!exists) {
    throw new Error('UNKNOWN_RFID_TAG');
  }
  tagOverrides.set(tagId, status);
  return getCurrentRfidSnapshot();
}

export function getCurrentRfidSnapshot(scenarioIdOverride?: string): RfidSnapshot {
  const targetId = scenarioIdOverride || activeScenarioId;
  const scenario = rfidConfig.scenarios.find((s) => s.scenarioId === targetId) ?? rfidConfig.scenarios[0];
  const now = new Date().toISOString();
  const useOverrides = !scenarioIdOverride || scenarioIdOverride === activeScenarioId;

  const tags: RfidTagState[] = scenario.tags.map((tag) => {
    const status = (useOverrides ? tagOverrides.get(tag.tagId) : undefined) ?? (tag.status as RfidTagStatus);
    return {
      tagId: tag.tagId,
      toolName: tag.toolName,
      category: tag.category,
      expectedCount: tag.expectedCount,
      observedCount: status === 'present' ? tag.expectedCount : 0,
      status,
      rssi: status === 'present' ? (tag.rssi ?? -48) : status === 'read_error' ? -83 : null,
      updatedAt: now,
    };
  });

  const hasReadError = tags.some((t) => t.status === 'read_error');
  return {
    reader: rfidConfig.reader,
    scenarioId: scenario.scenarioId,
    scenarioLabel: scenario.label,
    description: scenario.description,
    readerStatus: hasReadError ? 'error' : (scenario.readerStatus as 'online' | 'error'),
    updatedAt: now,
    tags,
  };
}
