import type { NextRequest } from 'next/server';
import { checkOrigin, handleError, json, rateLimit, requireSession } from '@/lib/api';
import { buildExportDocument, createShareLink } from '@/lib/session/export';
import { loadSession } from '@/lib/session/service';

export const runtime = 'nodejs';

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const auth = await requireSession(req, id);
  if (auth instanceof Response) return auth;
  const session = await loadSession(id);
  if (!session) return json({ error: { code: 'not_found', message: 'Not found' } }, { status: 404 });
  const doc = buildExportDocument(session);
  return json(doc, { headers: { 'Content-Disposition': `attachment; filename="checkout-comparison-${id.slice(-6)}.json"` } });
}

/** Creates a redacted, read-only share snapshot (no recordings, no private links, no personal details). */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const originErr = checkOrigin(req);
  if (originErr) return originErr;
  const auth = await requireSession(req, id);
  if (auth instanceof Response) return auth;
  try {
    if (!rateLimit(`share:${id}`, 20, 10 * 60 * 1000)) {
      return json({ error: { code: 'rate_limited', message: 'Too many share links. Try again shortly.' } }, { status: 429 });
    }
    const { token } = await createShareLink(id);
    return json({ token, url: `/s/${token}` }, { status: 201 });
  } catch (e) {
    return handleError(e);
  }
}
