import type { NextRequest } from 'next/server';
import { viewForRequest, checkOrigin, errorResponse, handleError, json, requireSession } from '@/lib/api';
import { loadSession, removeEvidence } from '@/lib/session/service';

export const runtime = 'nodejs';

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string; evidenceId: string }> }) {
  const { id, evidenceId } = await ctx.params;
  const originErr = checkOrigin(req);
  if (originErr) return originErr;
  const auth = await requireSession(req, id);
  if (auth instanceof Response) return auth;
  try {
    const session = await removeEvidence(id, evidenceId);
    return json(await viewForRequest(session, req));
  } catch (e) {
    return handleError(e);
  }
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string; evidenceId: string }> }) {
  const { id, evidenceId } = await ctx.params;
  const auth = await requireSession(req, id);
  if (auth instanceof Response) return auth;
  const session = await loadSession(id);
  const ev = session?.evidence.find((e) => e.id === evidenceId);
  if (!ev) return errorResponse(404, 'not_found', 'Evidence not found.');
  return json({ evidence: ev });
}
