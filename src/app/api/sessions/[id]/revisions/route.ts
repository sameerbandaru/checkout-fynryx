import type { NextRequest } from 'next/server';
import { viewForRequest, checkOrigin, errorResponse, handleError, json, readJsonBody, requireSession } from '@/lib/api';
import { selectRevision } from '@/lib/session/service';

export const runtime = 'nodejs';

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const originErr = checkOrigin(req);
  if (originErr) return originErr;
  const auth = await requireSession(req, id);
  if (auth instanceof Response) return auth;
  try {
    const body = await readJsonBody<{ offerId?: string; revisionId?: string | null }>(req);
    if (body.offerId !== 'A' && body.offerId !== 'B') return errorResponse(400, 'invalid', 'Unknown offer.');
    const session = await selectRevision(id, body.offerId, body.revisionId ?? null);
    return json(await viewForRequest(session, req));
  } catch (e) {
    return handleError(e);
  }
}
