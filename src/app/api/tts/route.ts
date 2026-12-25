import type { NextRequest } from 'next/server';
import { createHash } from 'node:crypto';
import { checkOrigin, errorResponse, handleError, json, rateLimit, readJsonBody, requireSessionAccess, readSessionIds } from '@/lib/api';
import { synthesizeSpeech, type TtsLanguage } from '@/lib/sarvam/speech';
import { KEYS, getStore } from '@/lib/store';

export const runtime = 'nodejs';
export const maxDuration = 60;

/** Spoken playback for the verdict, questions and explanations. Requires an owned session. */
export async function POST(req: NextRequest) {
  const originErr = checkOrigin(req);
  if (originErr) return originErr;
  try {
    const ids = readSessionIds(req);
    if (ids.length === 0) return errorResponse(403, 'forbidden', 'Open a comparison first.');
    const body = await readJsonBody<{ sessionId?: string; text?: string; language?: string; gender?: string }>(req);
    const sessionId = body.sessionId ?? ids[ids.length - 1];
    const denied = requireSessionAccess(req, sessionId);
    if (denied) return denied;

    const text = (body.text ?? '').trim();
    if (!text) return errorResponse(400, 'invalid', 'No text to speak.');
    if (text.length > 1200) return errorResponse(400, 'invalid', 'Text is too long to speak at once.');
    const language: TtsLanguage = body.language === 'hi-IN' ? 'hi-IN' : body.language === 'en-IN' ? 'en-IN' : 'te-IN';
    const gender = body.gender === 'male' ? 'male' : 'female';
    if (!rateLimit(`tts:${sessionId}`, 80, 60 * 60 * 1000)) {
      return errorResponse(429, 'rate_limited', 'Spoken playback limit reached for now. Please try again later.');
    }

    const hash = createHash('sha256').update(`${language}|${gender}|${text}`).digest('hex').slice(0, 32);
    const store = getStore();
    let audio = await store.getBinary(KEYS.ttsCache(hash));
    if (!audio) {
      const res = await synthesizeSpeech({ text, languageCode: language, gender });
      audio = { data: res.audio, contentType: 'audio/wav' };
      await store.putBinary(KEYS.ttsCache(hash), res.audio, 'audio/wav');
    }
    return new Response(new Uint8Array(audio.data), {
      status: 200,
      headers: {
        'Content-Type': 'audio/wav',
        'Content-Length': String(audio.data.length),
        'Cache-Control': 'private, max-age=3600',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (e) {
    return handleError(e);
  }
}
