import type { NextRequest } from 'next/server';
import { checkOrigin, errorResponse, handleError, json, rateLimit, readJsonBody, requireSession } from '@/lib/api';
import { generateFollowUp, generateQuestion, type QuestionLanguage } from '@/lib/session/operator';

export const runtime = 'nodejs';

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const originErr = checkOrigin(req);
  if (originErr) return originErr;
  const auth = await requireSession(req, id);
  if (auth instanceof Response) return auth;
  try {
    if (!rateLimit(`question:${id}`, 30, 10 * 60 * 1000)) {
      return errorResponse(429, 'rate_limited', 'Too many question drafts. Please wait a moment.');
    }
    const body = await readJsonBody<{ offerId?: string; language?: string; followUpReplyId?: string }>(req);
    const language = (body.language === 'hi-IN' || body.language === 'en-IN' ? body.language : 'te-IN') as QuestionLanguage;
    if (body.followUpReplyId) {
      if (body.offerId !== 'A' && body.offerId !== 'B') return errorResponse(400, 'invalid', 'Unknown offer.');
      const q = await generateFollowUp(id, body.offerId, language, body.followUpReplyId);
      return json(q);
    }
    const offerId = body.offerId === 'A' || body.offerId === 'B' ? body.offerId : null;
    const q = await generateQuestion(id, offerId, language);
    return json(q);
  } catch (e) {
    return handleError(e);
  }
}
