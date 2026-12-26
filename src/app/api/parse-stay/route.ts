import type { NextRequest } from 'next/server';
import { ALLOWED_AUDIO_MIME, checkOrigin, clientKey, errorResponse, handleError, json, rateLimit } from '@/lib/api';
import { parseStayFromAudio, parseStayFromText } from '@/lib/session/stay-voice';

export const runtime = 'nodejs';
export const maxDuration = 60;

/**
 * "Speak your stay": a short recording (≤ 30 s) is sent to Sarvam Dictate, which returns the
 * transcript and a structured JSON output with the check-in / check-out dates. The audio is
 * processed for this one request and is not stored.
 */
export async function POST(req: NextRequest) {
  const originErr = checkOrigin(req);
  if (originErr) return originErr;
  if (!rateLimit(clientKey(req, 'parse-stay'), 30, 10 * 60 * 1000)) {
    return errorResponse(429, 'rate_limited', 'Too many voice attempts from this connection. Please wait a few minutes.');
  }
  try {
    const contentType = req.headers.get('content-type') ?? '';
    if (contentType.includes('application/json')) {
      const raw = await req.text();
      if (raw.length > 4000) return errorResponse(400, 'invalid', 'Text is too long.');
      let text = '';
      try {
        text = String((JSON.parse(raw) as { text?: string }).text ?? '').trim();
      } catch {
        return errorResponse(400, 'invalid', 'Invalid request.');
      }
      if (!text) return errorResponse(400, 'invalid', 'Say or type your dates first.');
      const res = await parseStayFromText(text);
      return json(res);
    }

    const form = await req.formData();
    const file = form.get('file');
    if (!(file instanceof File)) return errorResponse(400, 'invalid', 'No recording was sent.');
    if (file.size === 0) return errorResponse(400, 'invalid', 'The recording is empty.');
    if (file.size > 10 * 1024 * 1024) return errorResponse(400, 'invalid', 'Recording is too large (max 10 MB).');
    const mime = (file.type || '').toLowerCase();
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    if (!ALLOWED_AUDIO_MIME.has(mime) && !['wav', 'mp3', 'm4a', 'webm', 'ogg', 'flac', 'aac', 'amr'].includes(ext)) {
      return errorResponse(400, 'invalid', 'Unsupported audio format.');
    }
    const languageHint = String(form.get('language') ?? '').trim() || undefined;
    const buffer = Buffer.from(await file.arrayBuffer());
    const res = await parseStayFromAudio({
      buffer,
      filename: (file.name || 'stay.webm').slice(0, 120),
      mime: mime || 'audio/webm',
      languageHint: languageHint === 'auto' ? undefined : languageHint,
    });
    return json(res);
  } catch (e) {
    return handleError(e);
  }
}
