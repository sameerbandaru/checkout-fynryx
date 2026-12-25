import type { NextRequest } from 'next/server';
import { errorResponse, requireSessionAccess } from '@/lib/api';
import { loadSession } from '@/lib/session/service';
import { KEYS, getStore } from '@/lib/store';

export const runtime = 'nodejs';

/**
 * Serves private evidence media (audio / document image / PDF) to the session owner only.
 * The browser never receives storage keys or direct blob URLs.
 */
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string; evidenceId: string }> }) {
  const { id, evidenceId } = await ctx.params;
  const denied = requireSessionAccess(req, id);
  if (denied) return denied;
  const session = await loadSession(id);
  if (!session) return errorResponse(404, 'not_found', 'Comparison not found.');
  const ev = session.evidence.find((e) => e.id === evidenceId);
  if (!ev) return errorResponse(404, 'not_found', 'Evidence not found.');

  const store = getStore();
  const ext = (ev.filename?.split('.').pop() ?? (ev.kind === 'voice' ? 'wav' : 'png')).toLowerCase().replace(/[^a-z0-9]/g, '');
  const candidates = [`${evidenceId}.${ext}`, `${evidenceId}.wav`, `${evidenceId}.png`, `${evidenceId}.jpg`, `${evidenceId}.pdf`];
  let found: { data: Buffer; contentType: string } | null = null;
  for (const name of candidates) {
    found = await store.getBinary(KEYS.media(id, evidenceId, name));
    if (found) break;
  }
  if (!found) return errorResponse(404, 'not_found', 'File not found.');
  const contentType = ev.mime || found.contentType || 'application/octet-stream';
  return new Response(new Uint8Array(found.data), {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Content-Length': String(found.data.length),
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Disposition': 'inline',
    },
  });
}
