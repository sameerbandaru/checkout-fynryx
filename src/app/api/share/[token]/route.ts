import type { NextRequest } from 'next/server';
import { errorResponse, json } from '@/lib/api';
import { loadShareSnapshot } from '@/lib/session/export';

export const runtime = 'nodejs';

export async function GET(_req: NextRequest, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const snap = await loadShareSnapshot(token);
  if (!snap) return errorResponse(404, 'not_found', 'This shared comparison was not found.');
  return json(snap, { headers: { 'Cache-Control': 'no-store' } });
}
