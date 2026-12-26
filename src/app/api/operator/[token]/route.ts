import type { NextRequest } from 'next/server';
import { ALLOWED_AUDIO_MIME, ALLOWED_DOC_MIME, checkOrigin, errorResponse, handleError, json, rateLimit } from '@/lib/api';
import { getOperatorView, submitOperatorReply } from '@/lib/session/operator';
import { SessionValidationError } from '@/lib/session/service';

export const runtime = 'nodejs';
export const maxDuration = 120;

export async function GET(_req: NextRequest, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const view = await getOperatorView(token);
  if (!view) return errorResponse(404, 'not_found', 'This link is not valid. Ask the student to send a new one.');
  return json(view, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const originErr = checkOrigin(req);
  if (originErr) return originErr;
  try {
    if (!rateLimit(`operator:${token}`, 20, 60 * 60 * 1000)) {
      return errorResponse(429, 'rate_limited', 'Too many submissions. Please wait a little and try again.');
    }
    const contentType = req.headers.get('content-type') ?? '';
    let text = '';
    let idempotencyKey: string | undefined;
    let file: { buffer: Buffer; filename: string; mime: string } | undefined;
    let audio: { buffer: Buffer; filename: string; mime: string } | undefined;

    if (contentType.includes('multipart/form-data')) {
      const form = await req.formData();
      text = String(form.get('text') ?? '').trim();
      idempotencyKey = String(form.get('idempotencyKey') ?? '').trim() || undefined;
      const a = form.get('audio');
      if (a instanceof File && a.size > 0) {
        if (a.size > 10 * 1024 * 1024) throw new SessionValidationError('Recording is too large (max 10 MB).');
        const mime = (a.type || '').toLowerCase();
        const ext = a.name.split('.').pop()?.toLowerCase() ?? '';
        if (!ALLOWED_AUDIO_MIME.has(mime) && !['wav', 'mp3', 'm4a', 'webm', 'ogg', 'flac', 'aac', 'amr'].includes(ext)) {
          throw new SessionValidationError('Unsupported audio format.');
        }
        audio = { buffer: Buffer.from(await a.arrayBuffer()), filename: (a.name || 'reply.webm').slice(0, 120), mime: mime || 'audio/webm' };
      }
      const f = form.get('file');
      if (f instanceof File && f.size > 0) {
        if (f.size > 15 * 1024 * 1024) throw new SessionValidationError('File is too large (max 15 MB).');
        const mime = (f.type || '').toLowerCase();
        const ext = f.name.split('.').pop()?.toLowerCase() ?? '';
        if (!ALLOWED_DOC_MIME.has(mime) && !['png', 'jpg', 'jpeg', 'webp', 'pdf'].includes(ext)) {
          throw new SessionValidationError('Attach a photo (JPG/PNG/WebP) or PDF of the revised written offer.');
        }
        file = { buffer: Buffer.from(await f.arrayBuffer()), filename: (f.name || 'revised-offer.png').slice(0, 120), mime: mime || 'image/png' };
      }
    } else {
      const raw = await req.text();
      if (raw.length > 20_000) throw new SessionValidationError('Reply is too long.');
      try {
        const b = JSON.parse(raw) as { text?: string; idempotencyKey?: string };
        text = String(b.text ?? '').trim();
        idempotencyKey = b.idempotencyKey?.slice(0, 80);
      } catch {
        throw new SessionValidationError('Invalid request.');
      }
    }

    if (!text && !file && !audio) throw new SessionValidationError('Write a reply or attach a revised written offer.');
    if (text.length > 4000) throw new SessionValidationError('Reply is too long (max 4000 characters).');

    const res = await submitOperatorReply({ channel: 'operator_link', token, text, file, audio, idempotencyKey });
    return json({
      ok: true,
      kind: res.reply.kind,
      stale: res.stale,
      revisionId: res.revisionId,
      warnings: res.warnings,
    });
  } catch (e) {
    return handleError(e);
  }
}
