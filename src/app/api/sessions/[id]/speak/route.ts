import type { NextRequest } from 'next/server';
import { checkOrigin, errorResponse, handleError, rateLimit, readJsonBody, requireSession } from '@/lib/api';
import { speakSummary } from '@/lib/session/speak';
import type { TtsLanguage } from '@/lib/sarvam/speech';

export const runtime = 'nodejs';
export const maxDuration = 60;

/** Spoken verdict / comparison summary in Telugu, Hindi or English. */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const originErr = checkOrigin(req);
  if (originErr) return originErr;
  const auth = await requireSession(req, id);
  if (auth instanceof Response) return auth;
  try {
    if (!rateLimit(`speak:${id}`, 40, 60 * 60 * 1000)) {
      return errorResponse(429, 'rate_limited', 'Spoken playback limit reached for now. Please try again later.');
    }
    const body = await readJsonBody<{ language?: string; checkOut?: string }>(req);
    const language: TtsLanguage = body.language === 'hi-IN' ? 'hi-IN' : body.language === 'en-IN' ? 'en-IN' : 'te-IN';
    const res = await speakSummary(id, language, body.checkOut);
    return new Response(new Uint8Array(res.audio), {
      status: 200,
      headers: {
        'Content-Type': 'audio/wav',
        'Content-Length': String(res.audio.length),
        'Cache-Control': 'private, max-age=600',
        'X-Content-Type-Options': 'nosniff',
        'X-Spoken-Text': encodeURIComponent(res.text.slice(0, 200)),
      },
    });
  } catch (e) {
    return handleError(e);
  }
}
