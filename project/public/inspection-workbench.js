const $ = (id) => document.getElementById(id);

const state = {
  selectedFile: null,
  objectUrl: null,
  currentRecord: null,
  rfidSnapshot: null,
  rfidScenarios: [],
  highlightedSlotId: null,
  requestSeq: 0,
  controller: null,
};

function showToast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove('show'), 2600);
}

function fmtTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('zh-CN', { hour12: false });
}

function statusBadgeHtml(status) {
  const map = {
    normal: ['ok', '正常无缺失'],
    alert_pending: ['error', '待人工确认'],
    confirmed: ['ok', '已确认归档'],
    needs_retake: ['warn', '质量待重拍'],
    pending: ['error', '待确认'],
    false_positive: ['ready', '已标误报'],
    resolved: ['ok', '已处置'],
  };
  const [cls, text] = map[status] || ['ready', status || '未知'];
  return `<span class="badge ${cls}">${text}</span>`;
}

/* Clock & Top Inspector Sync */
function updateClock() {
  $('topClock').textContent = new Date().toLocaleTimeString('zh-CN', { hour12: false });
}
setInterval(updateClock, 1000);
updateClock();

function syncInspectorChip() {
  const name = $('inspectorName').value.trim() || '值班机务员';
  const id = $('inspectorId').value.trim() || 'MF-001';
  $('topInspectorChip').textContent = `人员：${name} (${id})`;
}
$('inspectorName').addEventListener('input', syncInspectorChip);
$('inspectorId').addEventListener('input', syncInspectorChip);
syncInspectorChip();

/* Navigation Menu */
function switchView(viewName) {
  document.querySelectorAll('.nav-item').forEach((btn) => {
    const active = btn.dataset.view === viewName;
    btn.classList.toggle('active', active);
    if (active) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  });
  document.querySelectorAll('.view-pane').forEach((pane) => {
    pane.classList.toggle('active', pane.id === `view-${viewName}`);
  });
  if (viewName === 'alerts') loadAlertCenter();
  if (viewName === 'history') loadHistory();
  if (viewName === 'rfid') loadRfid();
  if (viewName === 'system') loadSystemStatus();
}

document.querySelectorAll('.nav-item').forEach((btn) => {
  btn.addEventListener('click', () => switchView(btn.dataset.view));
});
document.querySelectorAll('[data-jump]').forEach((btn) => {
  btn.addEventListener('click', () => switchView(btn.dataset.jump));
});

/* Stepper */
function setStepper(activeStep, failedStep = null) {
  document.querySelectorAll('#workflowStepper .step-item').forEach((el) => {
    const n = Number(el.dataset.step);
    el.className = 'step-item';
    if (failedStep === n) el.classList.add('fail');
    else if (n < activeStep) el.classList.add('done');
    else if (n === activeStep) el.classList.add('active');
  });
}

/* RFID Simulation */
async function loadRfid() {
  try {
    const res = await fetch('/api/rfid');
    const data = await res.json();
    if (!data.ok) return;
    state.rfidSnapshot = data.snapshot;
    state.rfidScenarios = data.scenarios || [];
    renderRfidPanels();
  } catch {}
}

async function switchRfidScenario(scenarioId) {
  const res = await fetch('/api/rfid', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ scenarioId }),
  });
  const data = await res.json();
  if (data.ok) {
    state.rfidSnapshot = data.snapshot;
    renderRfidPanels();
    showToast(`RFID 场景已切换：${data.snapshot.scenarioLabel}`);
  }
}

async function toggleRfidTag(tagId, status) {
  const res = await fetch('/api/rfid', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tagId, status }),
  });
  const data = await res.json();
  if (data.ok) {
    state.rfidSnapshot = data.snapshot;
    renderRfidPanels();
    showToast(`已更新标签 ${tagId} 状态`);
  }
}

function renderRfidPanels() {
  const snap = state.rfidSnapshot;
  if (!snap) return;

  // Mini card in workbench right column
  $('rfidMiniLabel').textContent = `${snap.scenarioLabel} · ${snap.readerStatus === 'online' ? '读写器正常' : '读取异常'}`;
  $('rfidMiniList').innerHTML = snap.tags.map((t) => {
    const badge = t.status === 'present'
      ? '<span class="badge ok">在位</span>'
      : t.status === 'missing'
        ? '<span class="badge error">离位</span>'
        : '<span class="badge warn">读取异常</span>';
    return `<div style="display:flex;justify-content:space-between;align-items:center;padding:6px 0;border-bottom:1px dashed var(--line)">
      <span><strong>${t.toolName}</strong> <small style="color:var(--muted)">(${t.tagId})</small></span>
      ${badge}
    </div>`;
  }).join('');

  // Full RFID console
  $('rfidReaderInfo').textContent = `${snap.reader.readerId} · ${snap.reader.location} · ${snap.reader.protocol}`;
  const rb = $('rfidReaderBadge');
  rb.className = `badge ${snap.readerStatus === 'online' ? 'ok' : 'error'}`;
  rb.textContent = snap.readerStatus === 'online' ? '读写器在线' : '检测到读取异常';

  $('rfidScenarioButtons').innerHTML = state.rfidScenarios.map((s) => {
    const active = s.scenarioId === snap.scenarioId;
    return `<button class="btn ${active ? 'accent' : ''}" style="justify-content:space-between;text-align:left;height:auto;padding:11px 14px" onclick="switchRfidScenario('${s.scenarioId}')">
      <div>
        <div style="font-weight:800">${s.label}</div>
        <div style="font-size:11px;opacity:.8;font-weight:500">${s.description}</div>
      </div>
      <span class="badge ${s.anomalyCount ? 'error' : 'ok'}">${s.anomalyCount ? s.anomalyCount + ' 项异常' : '全部正常'}</span>
    </button>`;
  }).join('');

  $('rfidFullTagList').innerHTML = snap.tags.map((t) => `
    <div class="rfid-tag-row">
      <div class="rfid-tag-info">
        <div style="font-weight:800">${t.toolName}</div>
        <div style="font-size:11px;color:var(--muted);white-space:nowrap">${t.tagId} · 信号 ${t.rssi !== null ? t.rssi + ' dBm' : '无回波'}</div>
      </div>
      <div class="rfid-tag-actions">
        <button class="btn sm ${t.status === 'present' ? 'ok' : ''}" onclick="toggleRfidTag('${t.tagId}','present')">在位</button>
        <button class="btn sm ${t.status === 'missing' ? 'danger' : ''}" onclick="toggleRfidTag('${t.tagId}','missing')">离位</button>
        <button class="btn sm ${t.status === 'read_error' ? 'accent' : ''}" onclick="toggleRfidTag('${t.tagId}','read_error')">异常</button>
      </div>
    </div>
  `).join('');
}

/* Workbench Upload & Analysis */
function showPreviewFile(file) {
  if (state.objectUrl) URL.revokeObjectURL(state.objectUrl);
  state.objectUrl = URL.createObjectURL(file);
  $('photoWrap').classList.add('has-photo');
  $('mainImage').src = state.objectUrl;
  $('mainImage').style.display = 'block';
  $('openPhotoPreview').hidden = false;
  $('emptyState').style.display = 'none';
  $('fileNameLabel').textContent = file.name;
  $('fileDimLabel').textContent = `${(file.size / 1024).toFixed(1)} KB · 准备检查`;
  $('canvasSub').textContent = `当前图片：${file.name} · 点击红框可联动高亮右侧告警`;
  $('overlay').innerHTML = '';
  $('retakeBanner').classList.remove('show');
  state.selectedFile = file;
  $('retryBtn').disabled = false;
  setStepper(1);
}

async function runAnalysis(file) {
  if (!file) return;
  state.controller?.abort();
  state.controller = new AbortController();
  const seq = ++state.requestSeq;

  $('uploadProgress').classList.add('show');
  $('retryBtn').disabled = true;
  $('canvasStatusBadge').className = 'badge';
  $('canvasStatusBadge').textContent = '检测中…';
  setStepper(2);

  const form = new FormData();
  form.append('image', file, file.name);
  form.append('mode', 'yolo');
  form.append('inspectorName', $('inspectorName').value.trim() || '值班机务员');
  form.append('inspectorId', $('inspectorId').value.trim() || 'MF-001');
  form.append('inspectorShift', $('inspectorShift').value);
  if ($('taskCode').value.trim()) form.append('taskCode', $('taskCode').value.trim());
  if (state.rfidSnapshot?.scenarioId) form.append('rfidScenarioId', state.rfidSnapshot.scenarioId);

  try {
    const res = await fetch('/api/analyze', {
      method: 'POST',
      body: form,
      signal: AbortSignal.any([state.controller.signal, AbortSignal.timeout(60000)]),
    });
    const payload = await res.json();
    if (seq !== state.requestSeq) return;
    const isQualityRejected = res.status === 422 && payload.error?.code === 'IMAGE_QUALITY_REJECTED';
    if (!res.ok && !isQualityRejected) throw new Error(payload.error?.message || '检测失败');

    if (payload.previewDataUrl) $('mainImage').src = payload.previewDataUrl;
    renderAnalysisPayload(payload);
    refreshSystemBadges();
    updateNavAlertBadge();
  } catch (err) {
    if (seq !== state.requestSeq) return;
    $('canvasStatusBadge').className = 'badge error';
    $('canvasStatusBadge').textContent = '检测失败';
    showToast(err.message || '检测请求失败');
  } finally {
    if (seq === state.requestSeq) {
      $('uploadProgress').classList.remove('show');
      $('retryBtn').disabled = false;
      state.controller = null;
    }
  }
}

function renderAnalysisPayload(payload) {
  state.currentRecord = {
    id: payload.inspectionId,
    alerts: payload.alerts || [],
    missingSlots: payload.missingSlots || [],
    overallStatus: payload.overallStatus || (payload.status === 'needs_retake' ? 'needs_retake' : 'alert_pending'),
    qualityCheck: payload.qualityCheck,
  };

  $('currentCheckIdBadge').textContent = payload.inspectionId || '已完成';
  $('fileDimLabel').innerHTML = `${payload.image?.width || 0} × ${payload.image?.height || 0} px · <span style="white-space:nowrap">任务 ${payload.taskCode || '—'}</span>`;
  $('timingFooter').textContent = `总耗时 ${Math.round(payload.timings?.totalMs || 0)} ms（推理 ${Math.round(payload.timings?.modelMs || 0)} ms）`;
  $('providerFooter').textContent = `推理引擎：${payload.executionProvider || payload.provider || 'ONNX Runtime'}`;

  // Quality Check UI
  const qc = payload.qualityCheck;
  if (qc) {
    const qBadge = $('qualityBadge');
    const checksHtml = Array.isArray(qc.checks) && qc.checks.length
      ? `<div style="margin-top:6px;display:grid;grid-template-columns:1fr 1fr;gap:4px 8px;font-size:11px">${qc.checks.map((c) => {
          const val = Number.isFinite(c.score) ? (c.score > 5 ? Math.round(c.score) : c.score.toFixed(2)) : '—';
          return `<span style="color:${c.passed ? 'var(--green)' : 'var(--red)'}">${c.passed ? '✓' : '✗'} ${c.label}: ${val}</span>`;
        }).join('')}</div>`
      : '';
    if (qc.status === 'needs_retake') {
      qBadge.className = 'badge error';
      qBadge.textContent = `待重拍 (${qc.score}分)`;
      $('qualityDetailBox').innerHTML = `<strong style="color:var(--red)">未通过：${(qc.issues || []).join('、')}</strong><br>${(qc.suggestions || []).join('；')}${checksHtml}`;
      $('retakeBanner').classList.add('show');
      $('retakeReasonText').textContent = `质量得分 ${qc.score} 分，未通过项：${(qc.issues || []).join('、')}`;
      $('retakeSuggestions').innerHTML = (qc.suggestions || []).map((s) => `<li>${s}</li>`).join('');
      setStepper(2, 2);
      $('canvasStatusBadge').className = 'badge warn';
      $('canvasStatusBadge').textContent = '质量待重拍';
    } else {
      qBadge.className = 'badge ok';
      qBadge.textContent = `合格 (${qc.score}分)`;
      $('qualityDetailBox').innerHTML = `<strong style="color:var(--green)">质量检查通过</strong>（${qc.algorithm || (qc.source === 'algorithm' ? '质量算法' : '默认放行')}）${checksHtml}`;
      $('retakeBanner').classList.remove('show');
      setStepper(4);
      $('canvasStatusBadge').className = 'badge ok';
      $('canvasStatusBadge').textContent = `已检出 ${payload.missingSlots?.length || 0} 个空槽`;
    }
  }

  drawBoxes(payload.missingSlots || [], payload.alerts || []);
  renderWorkbenchAlerts();
}

function drawBoxes(slots, alerts) {
  const overlay = $('overlay');
  overlay.innerHTML = '';
  const placedLabels = [];
  slots.forEach((slot, idx) => {
    const linkedAlert = alerts.find((a) => a.slotId === slot.id);
    const b = slot.bbox;
    const el = document.createElement('div');
    el.className = 'bbox';
    if (linkedAlert?.status === 'confirmed') el.classList.add('confirmed');
    if (linkedAlert?.status === 'false_positive') el.classList.add('false_positive');
    if (state.highlightedSlotId === slot.id) el.classList.add('highlighted');
    el.dataset.slotId = slot.id;
    el.style.left = `${b.x1 / 10}%`;
    el.style.top = `${b.y1 / 10}%`;
    el.style.width = `${(b.x2 - b.x1) / 10}%`;
    el.style.height = `${(b.y2 - b.y1) / 10}%`;
    const label = document.createElement('span');
    label.className = 'bbox-label';
    if (b.x1 > 620) label.classList.add('align-right');
    const crowdedAbove = placedLabels.some((p) => Math.abs(p.x - b.x1) < 180 && Math.abs(p.y - b.y1) < 75);
    if (b.y1 < 65 || crowdedAbove) label.classList.add('align-inside');
    placedLabels.push({ x: b.x1, y: b.y1 });
    label.textContent = `#${idx + 1} · ${Math.round(slot.confidence * 100)}%`;
    el.appendChild(label);
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      highlightPair(slot.id);
    });
    overlay.appendChild(el);
  });
  if ($('photoPreviewDialog').open) syncPhotoPreview();
}

function syncPhotoPreview() {
  $('photoPreviewImage').src = $('mainImage').src;
  $('photoPreviewOverlay').replaceChildren(...Array.from($('overlay').children, (box) => box.cloneNode(true)));
}

function openPhotoPreview() {
  syncPhotoPreview();
  $('openPhotoPreview').focus();
  $('photoPreviewDialog').showModal();
}

$('openPhotoPreview').addEventListener('click', openPhotoPreview);
$('mainImage').addEventListener('click', openPhotoPreview);
$('photoPreviewDialog').addEventListener('click', (event) => {
  if (event.target === event.currentTarget) event.currentTarget.close();
});

function highlightPair(slotId) {
  state.highlightedSlotId = slotId;
  document.querySelectorAll('.bbox').forEach((el) => {
    el.classList.toggle('highlighted', el.dataset.slotId === slotId);
  });
  document.querySelectorAll('.alert-card').forEach((el) => {
    const match = el.dataset.slotId === slotId;
    el.classList.toggle('highlighted', match);
    if (match) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });
}

function renderWorkbenchAlerts() {
  const rec = state.currentRecord;
  const alerts = rec?.alerts || [];
  const pendingCount = alerts.filter((a) => a.status === 'pending').length;
  $('alertCountText').textContent = String(alerts.length);
  $('confirmAllBtn').disabled = !rec?.id || pendingCount === 0;

  const box = $('summaryBox');
  const ob = $('overallBadge');
  if (!rec) {
    box.className = 'summary-box';
    ob.className = 'badge ready';
    ob.textContent = '待检测';
    return;
  }

  if (rec.qualityCheck?.status === 'needs_retake') {
    box.className = 'summary-box warn';
    ob.className = 'badge warn';
    ob.textContent = '质量待重拍';
    $('summaryLabel').textContent = 'QUALITY GATE · 建议重拍';
    $('summaryNum').textContent = '未进入检测';
    $('summaryDesc').textContent = '请按左侧建议重新拍摄并上传清晰工具盒照片。';
  } else if (alerts.length === 0) {
    box.className = 'summary-box ok';
    ob.className = 'badge ok';
    ob.textContent = '全部正常';
    $('summaryLabel').textContent = 'COMPLETE · 未发现异常';
    $('summaryNum').textContent = '0 条告警';
    $('summaryDesc').textContent = '视觉空槽与 RFID 大工具状态均正常，可人工复核后结束。';
  } else if (pendingCount > 0) {
    box.className = 'summary-box alert';
    ob.className = 'badge error';
    ob.textContent = `${pendingCount} 条待确认`;
    $('summaryLabel').textContent = 'ALERT · 存在待确认项';
    $('summaryNum').textContent = `${alerts.length} 条告警`;
    $('summaryDesc').textContent = '点击视觉告警卡片可联动高亮左侧画布对应检测框。';
  } else {
    box.className = 'summary-box ok';
    ob.className = 'badge ok';
    ob.textContent = '已确认归档';
    $('summaryLabel').textContent = 'CONFIRMED · 处理完成';
    $('summaryNum').textContent = `${alerts.length} 条已处理`;
    $('summaryDesc').textContent = '本次检测告警已全部由机务人员确认并归档。';
  }

  if (!alerts.length) {
    $('workbenchAlertList').innerHTML = '<div style="padding:18px;text-align:center;color:var(--muted);background:var(--bg-soft);border-radius:10px;font-size:12px">本次检测未产生告警</div>';
    return;
  }

  $('workbenchAlertList').innerHTML = alerts.map((a) => {
    const isDone = a.status !== 'pending';
    const srcTag = a.source === 'vision'
      ? '<span class="badge error">视觉空槽</span>'
      : '<span class="badge warn">RFID 大工具</span>';
    return `<div class="alert-card source-${a.source} ${isDone ? 'done' : ''} ${state.highlightedSlotId && state.highlightedSlotId === a.slotId ? 'highlighted' : ''}" data-slot-id="${a.slotId || ''}" onclick="${a.slotId ? `highlightPair('${a.slotId}')` : ''}">
      <div class="alert-top">
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
          ${srcTag}
          <span class="alert-title">${a.title}</span>
        </div>
        ${statusBadgeHtml(a.status)}
      </div>
      <div class="alert-detail">
        <strong>${a.toolName}</strong><br>
        ${a.detail}<br>
        <small>时间：${fmtTime(a.createdAt)}${a.handler ? ` · 处理人：${a.handler}` : ''}${a.note ? ` · 备注：${a.note}` : ''}</small>
      </div>
      <div class="alert-actions" onclick="event.stopPropagation()">
        <button class="btn ok sm" ${isDone ? 'disabled' : ''} onclick="handleAlertAction('${rec.id}','${a.id}','confirm')">确认缺漏</button>
        <button class="btn sm" ${isDone ? 'disabled' : ''} onclick="handleAlertAction('${rec.id}','${a.id}','false_positive')">标记误报</button>
      </div>
    </div>`;
  }).join('');
}

async function handleAlertAction(inspectionId, alertId, action) {
  const handler = $('inspectorName').value.trim() || '值班机务员';
  const note = $('confirmNoteInput').value.trim();
  const res = await fetch(`/api/inspections/${encodeURIComponent(inspectionId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ alertId, action, handler, note }),
  });
  const data = await res.json();
  if (!data.ok) return showToast('更新失败');
  if (state.currentRecord && state.currentRecord.id === inspectionId) {
    state.currentRecord.alerts = data.record.alerts;
    state.currentRecord.overallStatus = data.record.overallStatus;
    drawBoxes(state.currentRecord.missingSlots, state.currentRecord.alerts);
    renderWorkbenchAlerts();
  }
  updateNavAlertBadge();
  if (document.querySelector('#view-alerts.active')) loadAlertCenter();
  showToast(action === 'confirm_all' ? '已一键确认全部告警' : '告警状态已更新');
}

$('confirmAllBtn').addEventListener('click', () => {
  if (state.currentRecord?.id) handleAlertAction(state.currentRecord.id, undefined, 'confirm_all');
});

/* Upload Triggers */
$('uploadBtn').addEventListener('click', () => $('fileInput').click());
$('reuploadBtn').addEventListener('click', () => $('fileInput').click());
$('retryBtn').addEventListener('click', () => runAnalysis(state.selectedFile));
const idleTaskText = Object.fromEntries(
  ['canvasSub', 'canvasStatusBadge', 'fileNameLabel', 'fileDimLabel', 'qualityBadge', 'qualityDetailBox', 'timingFooter', 'providerFooter', 'summaryLabel', 'summaryNum', 'summaryDesc']
    .map((id) => [id, $(id).textContent.trim()]),
);

const idleAlertList = $('workbenchAlertList').firstElementChild.cloneNode(true);

$('newTaskBtn').addEventListener('click', () => {
  state.requestSeq++;
  state.controller?.abort();
  state.controller = null;
  state.currentRecord = null;
  state.selectedFile = null;
  state.highlightedSlotId = null;
  if (state.objectUrl) URL.revokeObjectURL(state.objectUrl);
  state.objectUrl = null;

  $('photoPreviewDialog').close();
  $('mainImage').style.display = 'none';
  $('mainImage').removeAttribute('src');
  $('photoPreviewImage').removeAttribute('src');
  $('photoWrap').classList.remove('has-photo');
  $('photoPreviewOverlay').replaceChildren();
  $('overlay').replaceChildren();
  $('openPhotoPreview').hidden = true;
  $('emptyState').style.display = '';
  $('fileInput').value = '';
  $('confirmNoteInput').value = '';
  $('retryBtn').disabled = true;
  $('uploadProgress').classList.remove('show');
  $('retakeBanner').classList.remove('show');
  $('retakeReasonText').textContent = '';
  $('retakeSuggestions').replaceChildren();
  for (const [id, text] of Object.entries(idleTaskText)) $(id).textContent = text;
  $('canvasStatusBadge').className = 'badge ready';
  $('qualityBadge').className = 'badge ready';
  setStepper(0);
  renderWorkbenchAlerts();
  $('workbenchAlertList').replaceChildren(idleAlertList.cloneNode(true));

  const taskCode = `TASK-${new Date().toISOString().slice(0,10).replace(/-/g,'')}-${Math.random().toString(36).slice(2,6).toUpperCase()}`;
  $('taskCode').value = taskCode;
  $('currentCheckIdBadge').textContent = taskCode;
  showToast('已创建新任务，请上传工具箱照片');
});

function acceptFile(file) {
  if (!file) return;
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    return showToast('仅支持 JPG、PNG 或 WEBP 图片');
  }
  if (file.size > 7 * 1024 * 1024) {
    return showToast('图片不能超过 7 MB');
  }
  showPreviewFile(file);
  runAnalysis(file);
}

$('fileInput').addEventListener('change', () => {
  acceptFile($('fileInput').files?.[0]);
  $('fileInput').value = '';
});

const zone = $('uploadZone');
zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('drag'); });
zone.addEventListener('dragleave', () => zone.classList.remove('drag'));
zone.addEventListener('drop', (e) => {
  e.preventDefault();
  zone.classList.remove('drag');
  acceptFile(e.dataTransfer.files?.[0]);
});

/* Alert Center */
async function loadAlertCenter() {
  const statusFilter = $('alertFilterStatus').value;
  const res = await fetch('/api/inspections?limit=60');
  const data = await res.json();
  const rows = [];
  for (const rec of data.records || []) {
    for (const a of rec.alerts || []) {
      if (statusFilter !== 'all' && a.status !== statusFilter) continue;
      rows.push({ rec, a });
    }
  }
  const tbody = $('alertCenterBody');
  if (!rows.length) {
    tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;color:var(--muted);padding:24px">当前筛选条件下无告警</td></tr>';
    return;
  }
  tbody.innerHTML = rows.map(({ rec, a }) => `
    <tr>
      <td><strong>${rec.id}</strong></td>
      <td>${a.source === 'vision' ? '<span class="badge error">视觉空槽</span>' : '<span class="badge warn">RFID</span>'}</td>
      <td><strong>${a.toolName}</strong><br><small style="color:var(--muted)">${a.detail}</small></td>
      <td>${a.level === 'high' ? '<span class="badge error">高</span>' : '<span class="badge warn">中</span>'}</td>
      <td>${rec.inspector?.name || '—'}</td>
      <td>${fmtTime(a.createdAt)}</td>
      <td>${statusBadgeHtml(a.status)}<br><small style="color:var(--muted)">${a.handler || ''}</small></td>
      <td>
        <div style="display:flex;gap:5px">
          <button class="btn ok sm" ${a.status !== 'pending' ? 'disabled' : ''} onclick="handleAlertAction('${rec.id}','${a.id}','confirm')">确认</button>
          <button class="btn sm" ${a.status !== 'pending' ? 'disabled' : ''} onclick="handleAlertAction('${rec.id}','${a.id}','false_positive')">误报</button>
        </div>
      </td>
    </tr>
  `).join('');
}
$('refreshAlertsBtn').addEventListener('click', loadAlertCenter);
$('alertFilterStatus').addEventListener('change', loadAlertCenter);

/* History View */
async function loadHistory() {
  const q = encodeURIComponent($('historySearch').value.trim());
  const status = encodeURIComponent($('historyStatusFilter').value);
  const res = await fetch(`/api/inspections?q=${q}&status=${status}&limit=60`);
  const data = await res.json();
  const records = data.records || [];
  const tbody = $('historyTableBody');
  if (!records.length) {
    tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:var(--muted);padding:24px">暂无匹配的历史检测记录</td></tr>';
    return;
  }
  tbody.innerHTML = records.map((r) => `
    <tr style="cursor:pointer" onclick="showHistoryDetail('${r.id}')">
      <td><strong>${r.id}</strong><br><small style="color:var(--muted)">${r.taskCode || ''}</small></td>
      <td>${fmtTime(r.createdAt)}</td>
      <td>${r.inspector?.name || '—'} (${r.inspector?.employeeId || ''})<br><small style="color:var(--muted)">${r.toolboxLabel || ''}</small></td>
      <td>${r.qualityCheck?.status === 'needs_retake' ? '<span class="badge warn">待重拍</span>' : `<span class="badge ok">${r.qualityCheck?.score ?? 94}分</span>`}</td>
      <td>空槽 ${r.visionResult?.missingSlots?.length || 0} · 告警 ${r.alerts?.length || 0}</td>
      <td>${statusBadgeHtml(r.overallStatus)}</td>
    </tr>
  `).join('');
}

async function showHistoryDetail(id) {
  const res = await fetch(`/api/inspections/${encodeURIComponent(id)}`);
  const data = await res.json();
  if (!data.ok) return;
  const r = data.record;
  const boxesHtml = (r.visionResult?.missingSlots || []).map((s, idx) => `
    <div style="position:absolute;left:${s.bbox.x1/10}%;top:${s.bbox.y1/10}%;width:${(s.bbox.x2-s.bbox.x1)/10}%;height:${(s.bbox.y2-s.bbox.y1)/10}%;border:2px solid var(--red);background:rgba(201,60,75,.15);border-radius:4px">
      <span style="position:absolute;left:1px;top:1px;background:var(--red);color:#fff;font-size:9px;line-height:1.2;padding:1px 4px;border-radius:3px">#${idx+1}</span>
    </div>
  `).join('');

  $('historyDetailBody').innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
      <strong>${r.id}</strong>
      ${statusBadgeHtml(r.overallStatus)}
    </div>
    <div style="font-size:12px;color:var(--muted);line-height:1.7;margin-bottom:10px">
      任务号：${r.taskCode} · 时间：${fmtTime(r.createdAt)}<br>
      检测人：${r.inspector?.name} (${r.inspector?.employeeId}) · 班次：${r.inspector?.shift}<br>
      模型：${r.visionResult?.model} · 后端：${r.visionResult?.executionProvider || r.visionResult?.provider || 'ONNX'} · 耗时：${r.visionResult?.timings?.totalMs ?? '—'} ms<br>
      RFID 场景：${r.rfidSnapshot?.scenarioLabel || '—'}
    </div>
    ${r.imageInfo?.previewDataUrl ? `<div style="position:relative;border-radius:10px;overflow:hidden;border:1px solid var(--line);margin-bottom:12px"><img src="${r.imageInfo.previewDataUrl}" style="display:block;width:100%"><div style="position:absolute;inset:0;pointer-events:none">${boxesHtml}</div></div>` : ''}
    <div style="font-weight:800;font-size:12px;margin-bottom:6px">告警与处理记录（${r.alerts?.length || 0}）</div>
    ${(r.alerts || []).length ? r.alerts.map((a) => `
      <div style="padding:8px 10px;border:1px solid var(--line);border-radius:8px;margin-bottom:6px;font-size:12px">
        <div style="display:flex;justify-content:space-between"><strong>${a.toolName}</strong>${statusBadgeHtml(a.status)}</div>
        <div style="color:var(--muted);margin-top:3px">${a.detail}${a.handler ? ` · 处理人：${a.handler}` : ''}</div>
      </div>
    `).join('') : '<div style="font-size:12px;color:var(--muted)">无告警记录</div>'}
  `;
}
$('refreshHistoryBtn').addEventListener('click', loadHistory);
$('historyStatusFilter').addEventListener('change', loadHistory);

/* System Status */
async function loadSystemStatus() {
  const res = await fetch('/api/system');
  const d = await res.json();
  if (!d.ok) return;
  $('systemKpiGrid').innerHTML = `
    <div class="card kpi-card"><div class="kpi-label">目标运行设备</div><div class="kpi-val">${d.device.target}</div><div class="kpi-sub">${d.device.jetsonDetected ? '已检测到 Jetson L4T 环境' : '本地 / Docker 演示环境'}</div></div>
    <div class="card kpi-card"><div class="kpi-label">推理后端 &amp; 最近耗时</div><div class="kpi-val">${d.runtime.lastInferenceMs !== null ? d.runtime.lastInferenceMs + ' ms' : '待首次推理'}</div><div class="kpi-sub">${d.model.executionProvider}</div></div>
    <div class="card kpi-card"><div class="kpi-label">累计检测 / 待确认告警</div><div class="kpi-val">${d.records.totalInspections} / ${d.records.pendingAlerts}</div><div class="kpi-sub">服务已运行 ${d.runtime.uptimeSec} 秒</div></div>
  `;
  $('systemDetailBody').innerHTML = `
    <strong>服务名称：</strong>${d.serviceName}<br>
    <strong>模型文件：</strong>${d.model.name}（${d.model.version}，输入尺寸 ${d.model.inputSize}）<br>
    <strong>YOLO Backend 配置：</strong>${d.model.backend} · <strong>当前执行 Provider：</strong>${d.model.executionProvider}<br>
    <strong>主机名 / CPU / 内存：</strong>${d.device.hostname} · ${d.device.cpus} 核 · ${d.device.totalMemMb} MB<br>
    <strong>Node.js 版本：</strong>${d.runtime.nodeVersion} · <strong>运行模式：</strong>${d.environment}<br>
    <strong>最近一次检测时间：</strong>${fmtTime(d.runtime.lastAnalyzedAt)}
  `;
}
$('refreshSystemBtn').addEventListener('click', loadSystemStatus);

async function refreshSystemBadges() {
  try {
    const [h, s] = await Promise.all([
      fetch('/api/health').then((r) => r.json()),
      fetch('/api/system').then((r) => r.json()),
    ]);
    if (h.ok) {
      $('serviceDot').classList.remove('offline');
      $('topServiceState').textContent = '检测服务在线';
    }
    if (s.ok) {
      const shortDevice = s.device.jetsonMode ? 'Jetson NX' : '本地工作站';
      $('topDeviceChip').textContent = `设备：${shortDevice}`;
      $('topModelChip').textContent = `模型：YOLO11n${s.runtime.lastInferenceMs !== null ? ` (${s.runtime.lastInferenceMs}ms)` : ''}`;
      $('navAlertBadge').textContent = String(s.records.pendingAlerts || 0);
      $('navAlertBadge').classList.toggle('show', (s.records.pendingAlerts || 0) > 0);
    }
  } catch {
    $('serviceDot').classList.add('offline');
    $('topServiceState').textContent = '检测服务未连接';
  }
}

async function updateNavAlertBadge() {
  try {
    const s = await fetch('/api/system').then((r) => r.json());
    if (s.ok) {
      $('navAlertBadge').textContent = String(s.records.pendingAlerts || 0);
      $('navAlertBadge').classList.toggle('show', (s.records.pendingAlerts || 0) > 0);
    }
  } catch {}
}

/* Initial Boot */
loadRfid();
refreshSystemBadges();
