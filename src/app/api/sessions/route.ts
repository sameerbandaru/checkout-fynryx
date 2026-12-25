import { NextResponse, type NextRequest } from 'next/server';
import { addSessionCookie, viewForRequest, checkOrigin, clientKey, errorResponse, handleError, json, rateLimit, readJsonBody } from '@/lib/api';
import { createSession, SessionValidationError } from '@/lib/session/service';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const originErr = checkOrigin(req);
  if (originErr) return originErr;
  if (!rateLimit(clientKey(req, 'create-session'), 30, 10 * 60 * 1000)) {
    return errorResponse(429, 'rate_limited', 'Too many comparisons started from this connection. Please wait a few minutes.');
  }
  try {
    const body = await readJsonBody<{
      checkIn?: string;
      checkOut?: string;
      city?: string;
      offers?: { A?: { name?: string }; B?: { name?: string } };
    }>(req);
    if (!body.checkIn || !body.checkOut) throw new SessionValidationError('Choose your check-in and check-out dates.');
    const session = await createSession({
      stay: { checkIn: body.checkIn, checkOut: body.checkOut, city: body.city?.trim().slice(0, 60) },
      offers: {
        A: { name: body.offers?.A?.name?.slice(0, 60) },
        B: { name: body.offers?.B?.name?.slice(0, 60) },
      },
    });
    const res = json(await viewForRequest(session, req), { status: 201 });
    addSessionCookie(res, req, session.id);
    return res;
  } catch (e) {
    return handleError(e);
  }
}

export async function GET() {
  return NextResponse.json({ ok: true });
}
