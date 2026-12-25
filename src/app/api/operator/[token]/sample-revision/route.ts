import type { NextRequest } from 'next/server';
import { checkOrigin, errorResponse, handleError, json, rateLimit } from '@/lib/api';
import { getOperatorView, submitOperatorReply } from '@/lib/session/operator';
import { readSampleFile } from '@/lib/session/demo';

export const runtime = 'nodejs';
export const maxDuration = 120;

/**
 * Demo helper: in the synthetic sample only, lets the operator attach the sample revised
 * written offer. It goes through the same document pipeline as a real upload.
 */
export async function POST(req: NextRequest, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const originErr = checkOrigin(req);
  if (originErr) return originErr;
  try {
    if (!rateLimit(`operator-sample:${token}`, 10, 60 * 60 * 1000)) {
      return errorResponse(429, 'rate_limited', 'Please wait a moment before trying again.');
    }
    const view = await getOperatorView(token);
    if (!view) return errorResponse(404, 'not_found', 'This link is not valid.');
    if (!view.synthetic) return errorResponse(403, 'forbidden', 'This option is only available for the synthetic sample.');
    if (view.expired) return errorResponse(410, 'expired', 'This link has expired.');
    const file = readSampleFile('revised-offer-A.png');
    const res = await submitOperatorReply({
      channel: 'operator_link',
      token,
      file,
      idempotencyKey: `sample-revision-${token}`,
    });
    return json({ ok: true, kind: res.reply.kind, revisionId: res.revisionId, warnings: res.warnings });
  } catch (e) {
    return handleError(e);
  }
}
