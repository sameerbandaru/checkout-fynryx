import type { NextRequest } from 'next/server';
import {
  ALLOWED_AUDIO_MIME,
  ALLOWED_DOC_MIME,
  LIMITS,
  viewForRequest,
  checkOrigin,
  errorResponse,
  handleError,
  json,
  requireSession,
} from '@/lib/api';
import { addEvidence, SessionValidationError } from '@/lib/session/service';
import { rateLimit } from '@/lib/api';

export const runtime = 'nodejs';
export const maxDuration = 120;

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const originErr = checkOrigin(req);
  if (originErr) return originErr;
  const auth = await requireSession(req, id);
  if (auth instanceof Response) return auth;
  try {
    if (!rateLimit(`evidence:${id}`, 24, 10 * 60 * 1000)) {
      return errorResponse(429, 'rate_limited', 'Too many uploads for this comparison. Please wait a few minutes.');
    }
    if (auth.session.aiCalls.length > LIMITS.aiCallsPerSession) {
      return errorResponse(429, 'budget', 'This comparison has reached its AI processing limit. Start a new comparison to continue.');
    }

    const form = await req.formData();
    const offerId = form.get('offerId');
    const kind = form.get('kind');
    if (offerId !== 'A' && offerId !== 'B') throw new SessionValidationError('Choose which PG this evidence belongs to.');
    if (kind !== 'voice' && kind !== 'document' && kind !== 'text') throw new SessionValidationError('Unknown evidence type.');

    const title = String(form.get('title') ?? '').trim().slice(0, 80) || undefined;
    const language = String(form.get('language') ?? '').trim() || undefined;
    const asRevision = form.get('asRevision') === '1' || form.get('asRevision') === 'true';
    const qualityNote = String(form.get('qualityNote') ?? '').trim().slice(0, 200) || undefined;

    if (kind === 'text') {
      const text = String(form.get('text') ?? '');
      if (!text.trim()) throw new SessionValidationError('Paste the listing or message text first.');
      if (text.length > LIMITS.textChars) throw new SessionValidationError('Text is too long.');
      const result = await addEvidence(id, { offerId, kind: 'text', text, title, language, asRevision });
      const session = (await import('@/lib/session/service')).loadSession;
      const fresh = await session(id);
      return json({ result, view: fresh ? await viewForRequest(fresh, req) : null }, { status: 201 });
    }

    const file = form.get('file');
    if (!(file instanceof File)) throw new SessionValidationError('Choose a file to upload.');
    const maxBytes = kind === 'voice' ? LIMITS.audioBytes : LIMITS.documentBytes;
    if (file.size === 0) throw new SessionValidationError('The file is empty.');
    if (file.size > maxBytes) throw new SessionValidationError(`File is too large (max ${Math.round(maxBytes / 1024 / 1024)} MB).`);

    const mime = (file.type || '').toLowerCase();
    const name = file.name || (kind === 'voice' ? 'voice.wav' : 'document.png');
    const ext = name.split('.').pop()?.toLowerCase() ?? '';
    if (kind === 'voice') {
      if (!ALLOWED_AUDIO_MIME.has(mime) && !['wav', 'mp3', 'm4a', 'webm', 'ogg', 'flac', 'aac', 'amr'].includes(ext)) {
        throw new SessionValidationError('Unsupported audio format. Use WAV, MP3, M4A, WebM, OGG or FLAC.');
      }
    } else {
      if (!ALLOWED_DOC_MIME.has(mime) && !['png', 'jpg', 'jpeg', 'webp', 'pdf'].includes(ext)) {
        throw new SessionValidationError('Unsupported document format. Use a photo (JPG/PNG/WebP) or PDF.');
      }
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const result = await addEvidence(id, {
      offerId,
      kind,
      buffer,
      filename: name.slice(0, 120),
      mime: mime || (kind === 'voice' ? 'audio/wav' : 'application/octet-stream'),
      title,
      language,
      asRevision,
      speaker: 'operator',
      qualityNote,
    });
    const { loadSession } = await import('@/lib/session/service');
    const fresh = await loadSession(id);
    return json({ result, view: fresh ? await viewForRequest(fresh, req) : null }, { status: 201 });
  } catch (e) {
    return handleError(e);
  }
}
