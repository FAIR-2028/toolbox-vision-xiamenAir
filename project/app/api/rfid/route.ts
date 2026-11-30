import { getCurrentRfidSnapshot, listRfidScenarios, setRfidScenario, setRfidTagStatus, type RfidTagStatus } from '../../../lib/rfid';

export const runtime = 'nodejs';

export async function GET() {
  return Response.json({
    ok: true,
    snapshot: getCurrentRfidSnapshot(),
    scenarios: listRfidScenarios(),
  });
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    if (typeof body?.scenarioId === 'string' && body.scenarioId) {
      const snapshot = setRfidScenario(body.scenarioId);
      return Response.json({ ok: true, snapshot });
    }
    if (typeof body?.tagId === 'string' && ['present', 'missing', 'read_error'].includes(body?.status)) {
      const snapshot = setRfidTagStatus(body.tagId, body.status as RfidTagStatus);
      return Response.json({ ok: true, snapshot });
    }
    return Response.json({ error: { code: 'INVALID_RFID_REQUEST', message: '请提供有效的 scenarioId 或 tagId/status' } }, { status: 400 });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'RFID_UPDATE_FAILED';
    return Response.json({ error: { code: message, message: 'RFID 模拟状态更新失败' } }, { status: 400 });
  }
}
