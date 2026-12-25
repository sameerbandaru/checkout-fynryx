import type { NextRequest } from 'next/server';
import { viewForRequest, checkOrigin, handleError, json, removeSessionCookie, requireSession } from '@/lib/api';
import { deleteSession } from '@/lib/session/service';

export const runtime = 'nodejs';

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const auth = await requireSession(req, id);
  if (auth instanceof Response) return auth;
  return json(await viewForRequest(auth.session, req));
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const originErr = checkOrigin(req);
  if (originErr) return originErr;
  const auth = await requireSession(req, id);
  if (auth instanceof Response) return auth;
  try {
    await deleteSession(id);
    const res = json({ ok: true, deleted: true });
    removeSessionCookie(res, req, id);
    return res;
  } catch (e) {
    return handleError(e);
  }
}
