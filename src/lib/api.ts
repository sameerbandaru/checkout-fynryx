import { NextResponse, type NextRequest } from 'next/server';
import { loadSession, getComparison, SessionNotFoundError, SessionValidationError } from '@/lib/session/service';
import { decorateReplies } from '@/lib/session/operator';
import { SarvamConfigError, SarvamError } from '@/lib/sarvam/client';
import { KEYS, getStore } from '@/lib/store';
import type { SessionData } from '@/lib/engine/types';

export const COOKIE_NAME = 'checkout_sessions';
export const COOKIE_MAX_AGE = 60 * 60 * 24 * 30; // 30 days

export function json(data: unknown, init?: ResponseInit): NextResponse {
  return NextResponse.json(data, init);
}

export function errorResponse(status: number, code: string, message: string, extra?: Record<string, unknown>): NextResponse {
  return NextResponse.json({ error: { code, message, ...extra } }, { status });
}

export function handleError(e: unknown): NextResponse {
  if (e instanceof SessionNotFoundError) return errorResponse(404, 'not_found', 'This comparison was not found. It may have been deleted.');
  if (e instanceof SessionValidationError) return errorResponse(400, 'invalid', e.message);
  if (e instanceof SarvamConfigError) return errorResponse(503, 'provider_not_configured', 'The AI service is not configured on this server.');
  if (e instanceof SarvamError) {
    const msg =
      e.status === 402
        ? 'The AI service credit balance is empty. Try again later or use saved sample results.'
        : e.status === 429
          ? 'The AI service is busy right now. Please retry in a moment.'
          : e.status === 403 || e.status === 401
            ? 'The AI service rejected the server credentials.'
            : `The AI service could not complete this request (${e.message}). You can retry or enter the term manually.`;
    return errorResponse(e.status === 402 ? 503 : 502, 'provider_error', msg, { service: e.service, status: e.status });
  }
  console.error('[api] unexpected error', e instanceof Error ? e.message : 'unknown');
  return errorResponse(500, 'internal', 'Something went wrong. Please try again.');
}

// ---------------- Session cookie (multiple sessions per browser) ----------------

export function readSessionIds(req: NextRequest): string[] {
  const raw = req.cookies.get(COOKIE_NAME)?.value;
  if (!raw) return [];
  try {
    const parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
    if (Array.isArray(parsed)) return parsed.filter((x) => typeof x === 'string').slice(-20);
  } catch {
    // ignore malformed cookie
  }
  return [];
}

function encodeSessionIds(ids: string[]): string {
  return Buffer.from(JSON.stringify(ids.slice(-20)), 'utf8').toString('base64url');
}

export function addSessionCookie(res: NextResponse, req: NextRequest, sessionId: string): void {
  const ids = [...new Set([...readSessionIds(req), sessionId])];
  res.cookies.set(COOKIE_NAME, encodeSessionIds(ids), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: COOKIE_MAX_AGE,
  });
}

export function removeSessionCookie(res: NextResponse, req: NextRequest, sessionId: string): void {
  const ids = readSessionIds(req).filter((id) => id !== sessionId);
  res.cookies.set(COOKIE_NAME, encodeSessionIds(ids), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: COOKIE_MAX_AGE,
  });
}

/** Ensures the caller owns this session via the httpOnly cookie. Returns 404 (not 403) to avoid confirming existence. */
export function requireSessionAccess(req: NextRequest, sessionId: string): NextResponse | null {
  const ids = readSessionIds(req);
  if (!ids.includes(sessionId)) {
    return errorResponse(404, 'not_found', 'This comparison was not found in this browser.');
  }
  return null;
}

/** Rejects cross-site cookie-authenticated mutations. */
export function checkOrigin(req: NextRequest): NextResponse | null {
  const origin = req.headers.get('origin');
  if (!origin) return null;
  try {
    const host = req.headers.get('host');
    const o = new URL(origin);
    if (host && o.host !== host) {
      return errorResponse(403, 'forbidden', 'Cross-site request rejected.');
    }
  } catch {
    return errorResponse(403, 'forbidden', 'Bad origin.');
  }
  return null;
}

// ---------------- Rate limiting (best effort, per server instance) ----------------

interface Bucket {
  hits: number[];
}
const buckets = new Map<string, Bucket>();

export function rateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const b = buckets.get(key) ?? { hits: [] };
  b.hits = b.hits.filter((t) => now - t < windowMs);
  if (b.hits.length >= limit) {
    buckets.set(key, b);
    return false;
  }
  b.hits.push(now);
  buckets.set(key, b);
  if (buckets.size > 5000) {
    // Drop the oldest entries to bound memory.
    const firstKey = buckets.keys().next().value;
    if (firstKey) buckets.delete(firstKey);
  }
  return true;
}

export function clientKey(req: NextRequest, scope: string): string {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'local';
  return `${scope}:${ip}`;
}

export async function readJsonBody<T = Record<string, unknown>>(req: NextRequest, maxBytes = 64_000): Promise<T> {
  const text = await req.text();
  if (text.length > maxBytes) throw new SessionValidationError('Request body is too large.');
  if (!text.trim()) return {} as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new SessionValidationError('Request body is not valid JSON.');
  }
}

export const LIMITS = {
  audioBytes: 15 * 1024 * 1024,
  documentBytes: 15 * 1024 * 1024,
  textChars: 20_000,
  aiCallsPerSession: 220,
};

export const ALLOWED_AUDIO_MIME = new Set([
  'audio/wav', 'audio/x-wav', 'audio/wave', 'audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/m4a', 'audio/x-m4a',
  'audio/webm', 'audio/ogg', 'audio/flac', 'audio/aac', 'audio/amr', 'video/webm',
]);
export const ALLOWED_DOC_MIME = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'application/pdf']);

/** Client-safe session view (no storage keys, no operator tokens, no secrets). */
export interface SessionView {
  session: SessionData;
  comparison: ReturnType<typeof getComparison>;
  replies: ReturnType<typeof decorateReplies>;
  canGenerateQuestion: boolean;
  aiSummary: { calls: number; estCostInr: number; latencyMs: number };
}

export async function buildSessionView(session: SessionData): Promise<SessionView> {
  const comparison = getComparison(session);
  const replies = decorateReplies(session);
  const calls = session.aiCalls.filter((c) => c.service !== 'document-ai' || c.latencyMs > 0);
  return {
    session: redactSession(session),
    comparison,
    replies,
    canGenerateQuestion: !!comparison.decisive,
    aiSummary: {
      calls: calls.length,
      estCostInr: Math.round(calls.reduce((a, c) => a + (c.estCostInr || 0), 0) * 100) / 100,
      latencyMs: calls.reduce((a, c) => a + (c.latencyMs || 0), 0),
    },
  };
}

/** UI language requested by the client (?lang=te-IN|hi-IN). English is the default and untranslated. */
export function langFromRequest(req: NextRequest): 'te-IN' | 'hi-IN' | null {
  const l = req.nextUrl.searchParams.get('lang');
  return l === 'te-IN' || l === 'hi-IN' ? l : null;
}

/**
 * Builds the client view and, when a non-English UI language is requested, translates the
 * dynamic display strings (verdict, findings, claim labels, history) with Mayura (cached).
 */
export async function viewForRequest(session: SessionData, req: NextRequest): Promise<SessionView> {
  const view = await buildSessionView(session);
  const lang = langFromRequest(req);
  if (!lang) return view;
  try {
    const { localizeView } = await import('@/lib/session/localize');
    return await localizeView(view, lang);
  } catch {
    return view;
  }
}

/** Removes fields the browser never needs (storage keys, raw operator tokens). */
export function redactSession(session: SessionData): SessionData {
  const clone: SessionData = JSON.parse(JSON.stringify(session));
  clone.operatorRequests = clone.operatorRequests.map((r) => ({ ...r, token: r.token ? '••••' : '' }));
  return clone;
}

export async function requireSession(req: NextRequest, sessionId: string): Promise<{ session: SessionData } | NextResponse> {
  const denied = requireSessionAccess(req, sessionId);
  if (denied) return denied;
  const session = await loadSession(sessionId);
  if (!session) return errorResponse(404, 'not_found', 'This comparison was not found. It may have been deleted.');
  return { session };
}

export { KEYS, getStore };
