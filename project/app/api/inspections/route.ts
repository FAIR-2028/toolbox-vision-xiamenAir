import { listInspections, saveInspection, type InspectionRecord } from '../../../lib/inspection-store';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const status = searchParams.get('status') || undefined;
  const inspector = searchParams.get('inspector') || undefined;
  const q = searchParams.get('q') || undefined;
  const limit = Number(searchParams.get('limit') || 50);

  const records = await listInspections({ status, inspector, q, limit });
  return Response.json({ ok: true, records });
}

export async function POST(req: Request) {
  try {
    const record = (await req.json()) as InspectionRecord;
    if (!record || typeof record.id !== 'string' || !record.createdAt) {
      return Response.json({ error: { code: 'INVALID_RECORD', message: '无效的检测记录' } }, { status: 400 });
    }
    const saved = await saveInspection(record);
    return Response.json({ ok: true, record: saved });
  } catch {
    return Response.json({ error: { code: 'SAVE_FAILED', message: '保存检测记录失败' } }, { status: 500 });
  }
}
