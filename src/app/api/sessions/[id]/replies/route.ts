import type { NextRequest } from 'next/server';
import { viewForRequest, checkOrigin, errorResponse, handleError, json, rateLimit, readJsonBody, requireSession } from '@/lib/api';
import { submitOperatorReply } from '@/lib/session/operator';
import { loadSession } from '@/lib/session/service';

export const runtime = 'nodejs';
export const maxDuration = 120;

/** Manual reply: when sharing a link isn't possible, the student pastes what the operator said. */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const originErr = checkOrigin(req);
  if (originErr) return originErr;
  const auth = await requireSession(req, id);
  if (auth instanceof Response) return auth;
  try {
    if (!rateLimit(`manual-reply:${id}`, 30, 10 * 60 * 1000)) {
      return errorResponse(429, 'rate_limited', 'Too many replies added. Please wait a moment.');
    }
    const body = await readJsonBody<{ offerId?: string; requestId?: string; text?: string }>(req);
    if (body.offerId !== 'A' && body.offerId !== 'B') return errorResponse(400, 'invalid', 'Choose which operator replied.');
    const text = (body.text ?? '').trim();
    if (!text) return errorResponse(400, 'invalid', 'Paste what the operator said.');
    const res = await submitOperatorReply({
      channel: 'manual',
      sessionId: id,
      requestId: body.requestId,
      text,
      ...(body.offerId ? { offerId: body.offerId } : {}),
    } as Parameters<typeof submitOperatorReply>[0]);
    const fresh = await loadSession(id);
    return json({ reply: res.reply, stale: res.stale, warnings: res.warnings, view: fresh ? await viewForRequest(fresh, req) : null }, { status: 201 });
  } catch (e) {
    return handleError(e);
  }
}
