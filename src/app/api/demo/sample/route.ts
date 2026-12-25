import type { NextRequest } from 'next/server';
import { addSessionCookie, viewForRequest, checkOrigin, clientKey, errorResponse, handleError, json, rateLimit } from '@/lib/api';
import { createSampleSession } from '@/lib/session/demo';

export const runtime = 'nodejs';
export const maxDuration = 120;

export async function POST(req: NextRequest) {
  const originErr = checkOrigin(req);
  if (originErr) return originErr;
  if (!rateLimit(clientKey(req, 'demo-sample'), 40, 10 * 60 * 1000)) {
    return errorResponse(429, 'rate_limited', 'The sample has been opened many times from this connection. Please wait a few minutes and try again.');
  }
  try {
    const session = await createSampleSession();
    const res = json(await viewForRequest(session, req), { status: 201 });
    addSessionCookie(res, req, session.id);
    return res;
  } catch (e) {
    return handleError(e);
  }
}
