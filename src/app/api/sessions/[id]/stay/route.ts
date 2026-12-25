import type { NextRequest } from 'next/server';
import { viewForRequest, checkOrigin, handleError, json, readJsonBody, requireSession } from '@/lib/api';
import { setStay } from '@/lib/session/service';

export const runtime = 'nodejs';

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const originErr = checkOrigin(req);
  if (originErr) return originErr;
  const auth = await requireSession(req, id);
  if (auth instanceof Response) return auth;
  try {
    const body = await readJsonBody<{ checkIn?: string; checkOut?: string; city?: string }>(req);
    const session = await setStay(id, { checkIn: body.checkIn ?? '', checkOut: body.checkOut ?? '', city: body.city });
    return json(await viewForRequest(session, req));
  } catch (e) {
    return handleError(e);
  }
}
