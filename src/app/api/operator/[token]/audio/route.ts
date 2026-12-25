import type { NextRequest } from 'next/server';
import { createHash } from 'node:crypto';
import { checkOrigin, errorResponse, handleError, rateLimit } from '@/lib/api';
import { getOperatorView } from '@/lib/session/operator';
import { synthesizeSpeech, type TtsLanguage } from '@/lib/sarvam/speech';
import { KEYS, getStore } from '@/lib/store';

export const runtime = 'nodejs';
export const maxDuration = 60;

/** Spoken playback of the question for the operator (accessibility, low-literacy support). */
export async function POST(req: NextRequest, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const originErr = checkOrigin(req);
  if (originErr) return originErr;
  try {
    const view = await getOperatorView(token);
    if (!view) return errorResponse(404, 'not_found', 'This link is not valid.');
    if (!rateLimit(`operator-audio:${token}`, 30, 60 * 60 * 1000)) {
      return errorResponse(429, 'rate_limited', 'Too many audio requests. Try again shortly.');
    }
    const language: TtsLanguage = view.language === 'hi-IN' ? 'hi-IN' : view.language === 'en-IN' ? 'en-IN' : 'te-IN';
    const text = view.questionLocal.slice(0, 1200);
    const hash = createHash('sha256').update(`op|${language}|${text}`).digest('hex').slice(0, 32);
    const store = getStore();
    let audio = await store.getBinary(KEYS.ttsCache(hash));
    if (!audio) {
      const res = await synthesizeSpeech({ text, languageCode: language, gender: 'female' });
      audio = { data: res.audio, contentType: 'audio/wav' };
      await store.putBinary(KEYS.ttsCache(hash), res.audio, 'audio/wav');
    }
    return new Response(new Uint8Array(audio.data), {
      status: 200,
      headers: { 'Content-Type': 'audio/wav', 'Content-Length': String(audio.data.length), 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff' },
    });
  } catch (e) {
    return handleError(e);
  }
}
