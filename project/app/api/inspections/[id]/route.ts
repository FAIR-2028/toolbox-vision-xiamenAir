import { getInspectionById, updateInspectionAlert } from '../../../../lib/inspection-store';

export const runtime = 'nodejs';

export async function GET(_req: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const record = await getInspectionById(id);
  if (!record) {
    return Response.json({ error: { code: 'NOT_FOUND', message: '未找到该检测记录' } }, { status: 404 });
  }
  return Response.json({ ok: true, record });
}

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const body = await req.json();
    const action = body?.action;
    if (!['confirm', 'false_positive', 'resolve', 'confirm_all'].includes(action)) {
      return Response.json({ error: { code: 'INVALID_ACTION', message: '无效的告警处理操作' } }, { status: 400 });
    }
    const handler = typeof body?.handler === 'string' && body.handler.trim() ? body.handler.trim() : '值班机务员';
    const updated = await updateInspectionAlert({
      inspectionId: id,
      alertId: typeof body?.alertId === 'string' ? body.alertId : undefined,
      action,
      handler,
      note: typeof body?.note === 'string' ? body.note.trim() : undefined,
    });
    if (!updated) {
      return Response.json({ error: { code: 'NOT_FOUND', message: '未找到该检测记录' } }, { status: 404 });
    }
    return Response.json({ ok: true, record: updated });
  } catch {
    return Response.json({ error: { code: 'UPDATE_FAILED', message: '更新告警状态失败' } }, { status: 500 });
  }
}
