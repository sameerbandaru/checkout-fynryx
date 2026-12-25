import type { NextRequest } from 'next/server';
import { checkOrigin, errorResponse, handleError, json, rateLimit, readJsonBody, requireSession } from '@/lib/api';
import { createOperatorRequest, type QuestionLanguage } from '@/lib/session/operator';

export const runtime = 'nodejs';

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> } | { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const originErr = checkOrigin(req);
  if (originErr) return originErr;
  const auth = await requireSession(req, id);
  if (auth instanceof Response) return auth;
  try {
    if (!rateLimit(`opreq:${id}`, 20, 10 * 60 * 1000)) {
      return errorResponse(429, 'rate_limited', 'Too many operator links created. Please wait a moment.');
    }
    const body = await readJsonBody<{ offerId?: string; language?: string }>(req);
    if (body.offerId !== 'A' && body.offerId !== 'B') return errorResponse(400, 'invalid', 'Unknown offer.');
    const language = (body.language === 'hi-IN' || body.language === 'en-IN' ? body.language : 'te-IN') as QuestionLanguage;
    const { request, token } = await createOperatorRequest(id, body.offerId, language);
    return json({
      request: {
        id: request.id,
        offerId: request.offerId,
        offerName: request.offerName,
        questionEnglish: request.questionEnglish,
        questionLocal: request.questionLocal,
        questionLanguage: request.questionLanguage,
        askedForStay: request.askedForStay,
        expiresAt: request.expiresAt,
        status: request.status,
      },
      token,
      url: `/o/${token}`,
    });
  } catch (e) {
    return handleError(e);
  }
}
