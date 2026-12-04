import test from 'node:test';
import assert from 'node:assert/strict';

const base = process.env.TEST_BASE_URL || 'http://127.0.0.1:3002';

test('system endpoint reports device, model, and runtime info', async () => {
  const res = await fetch(`${base}/api/system`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.ok, true);
  assert.ok(data.device?.target);
  assert.equal(data.model?.name, 'empty-slot-yolo11n.onnx');
  assert.equal(typeof data.runtime?.uptimeSec, 'number');
});

test('rfid simulation endpoint supports scenario switch and tag override', async () => {
  const initial = await fetch(`${base}/api/rfid`).then((r) => r.json());
  assert.equal(initial.ok, true);
  assert.ok(initial.scenarios.length >= 4);

  const switched = await fetch(`${base}/api/rfid`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ scenarioId: 'missing_torque_wrench' }),
  }).then((r) => r.json());
  assert.equal(switched.ok, true);
  assert.equal(switched.snapshot.scenarioId, 'missing_torque_wrench');
  assert.ok(switched.snapshot.tags.some((t) => t.status === 'missing'));

  const tagUpdated = await fetch(`${base}/api/rfid`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tagId: 'EPC-LG-002', status: 'read_error' }),
  }).then((r) => r.json());
  assert.equal(tagUpdated.ok, true);
  assert.equal(tagUpdated.snapshot.readerStatus, 'error');

  await fetch(`${base}/api/rfid`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ scenarioId: 'all_present' }),
  });
});

test('inspections persistence and alert confirmation workflow', async () => {
  const id = `CHK-TEST-${Date.now()}`;
  const now = new Date().toISOString();
  const payload = {
    id,
    requestId: 'req-test-1',
    taskCode: 'TASK-TEST-01',
    toolboxId: 'mixed',
    toolboxLabel: '两套混合小工具箱（统一模型）',
    createdAt: now,
    inspector: { name: '测试机务员', employeeId: 'MF-999', shift: '白班' },
    imageInfo: { fileName: 'test.jpg', width: 1024, height: 768, sizeBytes: 12345 },
    qualityCheck: { status: 'passed', score: 95, issues: [], suggestions: [], source: 'stub' },
    visionResult: {
      mode: 'yolo',
      provider: 'onnx-runtime',
      model: 'YOLO11n · 实拍空槽',
      status: 'needs_review',
      missingSlots: [{ id: 'yolo-empty-1', classId: 'empty_slot', label: '空槽候选', confidence: 0.88, bbox: { x1: 100, y1: 100, x2: 200, y2: 200 } }],
    },
    rfidSnapshot: {
      reader: { readerId: 'RFID-HANGAR-01', location: '测试台', protocol: 'UHF' },
      scenarioId: 'all_present',
      scenarioLabel: '大工具全部在位',
      description: 'test',
      readerStatus: 'online',
      updatedAt: now,
      tags: [],
    },
    alerts: [
      {
        id: 'ALT-V-1',
        source: 'vision',
        level: 'high',
        title: '视觉空槽告警 #1',
        toolName: '空槽候选',
        detail: '置信度 88%',
        createdAt: now,
        slotId: 'yolo-empty-1',
        status: 'pending',
      },
    ],
    overallStatus: 'alert_pending',
  };

  const saved = await fetch(`${base}/api/inspections`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }).then((r) => r.json());
  assert.equal(saved.ok, true);

  const list = await fetch(`${base}/api/inspections?inspector=MF-999`).then((r) => r.json());
  assert.equal(list.ok, true);
  assert.ok(list.records.some((r) => r.id === id));

  const confirmed = await fetch(`${base}/api/inspections/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ alertId: 'ALT-V-1', action: 'confirm', handler: '复核员A', note: '已现场确认' }),
  }).then((r) => r.json());
  assert.equal(confirmed.ok, true);
  assert.equal(confirmed.record.overallStatus, 'confirmed');
  assert.equal(confirmed.record.alerts[0].status, 'confirmed');
  assert.equal(confirmed.record.alerts[0].handler, '复核员A');
});

test('inspection.html renders all 6 navigation menu items', async () => {
  const html = await fetch(`${base}/inspection.html`).then((r) => r.text());
  for (const label of ['现场检测', '告警中心', '检测历史', 'RFID 模拟', '系统状态', '使用说明']) {
    assert.ok(html.includes(label), `Missing menu item: ${label}`);
  }
});
