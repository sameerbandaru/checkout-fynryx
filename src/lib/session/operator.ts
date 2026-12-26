import { KEYS, getStore } from '@/lib/store';
import { randomId, randomToken } from '@/lib/ids';
import { computeStay, formatDateShort } from '@/lib/engine/dates';
import { formatINR } from '@/lib/engine/money';
import type {
  Claim,
  ComparisonResult,
  OfferId,
  OperatorReply,
  OperatorRequest,
  SessionData,
} from '@/lib/engine/types';
import { newTracker } from '@/lib/sarvam/client';
import { dictateAudio } from '@/lib/sarvam/dictate';
import { translateText, numbersPreservedSafe } from './translate-helpers';
import { classifyReply } from '@/lib/pipeline/reply';
import { basisForSource, buildClaim } from '@/lib/pipeline/claims';
import { addEvidence, getComparison, loadSession, mutateSession, refreshFindings, SessionNotFoundError, SessionValidationError } from './service';

export type QuestionLanguage = 'te-IN' | 'hi-IN' | 'en-IN';

const REQUEST_TTL_MS = 72 * 60 * 60 * 1000;

/** Deterministic, precise English clarification built from the decisive threshold. */
export function buildQuestionEnglish(session: SessionData, comparison: ComparisonResult): { english: string; offerId: OfferId; depositPaise: number } | null {
  const d = comparison.decisive;
  if (!d) return null;
  const offerId = d.offerId;
  const primary = comparison.offers[offerId].scenarios[0];
  const deposit = primary?.cost.depositPaise ?? null;
  const stay = session.stay;
  const stayText = `${formatDateShort(stay.checkIn)} to ${formatDateShort(stay.checkOut)}`;
  const depositText = deposit !== null ? `my ${formatINR(deposit)} deposit` : 'my deposit';
  const english = `If I check in on ${formatDateShort(stay.checkIn)} and leave on ${formatDateShort(stay.checkOut)} after giving the required notice, how much of ${depositText} will you deduct in total? Could you confirm that in the written offer?`;
  void stayText;
  return { english, offerId, depositPaise: deposit ?? 0 };
}

export interface GeneratedQuestion {
  english: string;
  local: string;
  language: QuestionLanguage;
  offerId: OfferId;
  depositPaise: number;
  warning?: string;
}

export async function generateQuestion(sessionId: string, offerId: OfferId | null, language: QuestionLanguage): Promise<GeneratedQuestion> {
  const session = await loadSession(sessionId);
  if (!session) throw new SessionNotFoundError();
  const comparison = getComparison(session);
  const built = buildQuestionEnglish(session, comparison);
  if (!built) {
    throw new SessionValidationError(comparison.noQuestionReason ?? 'There is no unresolved term that changes the decision.');
  }
  const targetOffer = offerId ?? built.offerId;
  if (targetOffer !== built.offerId) {
    throw new SessionValidationError('The decisive question is for the other offer.');
  }
  const tracker = newTracker();
  let local = built.english;
  let warning: string | undefined;
  if (language !== 'en-IN') {
    try {
      const tr = await translateText({ input: built.english, source: 'en-IN', target: language, mode: 'formal', tracker });
      local = tr.translatedText;
      if (!numbersPreservedSafe(built.english, local)) {
        warning = 'The translation may have altered a number. Please check the English version before sending.';
      }
    } catch {
      local = built.english;
      warning = 'Translation was unavailable; showing the English question.';
    }
  }
  // Persist the AI usage for cost transparency.
  await mutateSession(sessionId, (s) => {
    s.aiCalls.push(...tracker.calls);
  });
  return { english: built.english, local, language, offerId: built.offerId, depositPaise: built.depositPaise, warning };
}

/**
 * Follow-up question after a reply that did not settle the term:
 *  - vague/refusal → ask for the exact amount in rupees;
 *  - specific claim → ask for the same figure in the written offer.
 */
export async function generateFollowUp(sessionId: string, offerId: OfferId, language: QuestionLanguage, replyId: string): Promise<GeneratedQuestion> {
  const session = await loadSession(sessionId);
  if (!session) throw new SessionNotFoundError();
  const reply = session.replies.find((r) => r.id === replyId && r.offerId === offerId);
  if (!reply) throw new SessionValidationError('Reply not found.');
  const comparison = getComparison(session);
  const primary = comparison.offers[offerId].scenarios[0];
  const deposit = primary?.cost.depositPaise ?? null;
  const depositText = deposit !== null ? formatINR(deposit) : 'my';
  const ci = formatDateShort(session.stay.checkIn);
  const co = formatDateShort(session.stay.checkOut);
  let english: string;
  if (reply.kind === 'specific_claim' && reply.deductionAmountPaise !== null) {
    english = `Thank you. Could you confirm in the written offer that a total of ${formatINR(reply.deductionAmountPaise ?? 0)} will be deducted from my ${depositText} deposit if I check in on ${ci} and leave on ${co} after giving the required notice?`;
  } else {
    english = `Could you tell me the exact amount in rupees that will be deducted from my ${depositText} deposit if I check in on ${ci} and leave on ${co} after giving the required notice? I need the figure to plan my stay.`;
  }
  const tracker = newTracker();
  let local = english;
  let warning: string | undefined;
  if (language !== 'en-IN') {
    try {
      const tr = await translateText({ input: english, source: 'en-IN', target: language, mode: 'formal', tracker });
      local = tr.translatedText;
      if (!numbersPreservedSafe(english, local)) warning = 'The translation may have altered a number. Please check the English version before sending.';
    } catch {
      local = english;
      warning = 'Translation was unavailable; showing the English question.';
    }
  }
  await mutateSession(sessionId, (s) => {
    s.aiCalls.push(...tracker.calls);
  });
  return { english, local, language, offerId, depositPaise: deposit ?? 0, warning };
}

interface OperatorPointer {
  requestId: string;
  sessionId: string;
  offerId: OfferId;
  expiresAt: string;
  createdAt: string;
}

export async function createOperatorRequest(
  sessionId: string,
  offerId: OfferId,
  language: QuestionLanguage,
): Promise<{ request: OperatorRequest; token: string }> {
  const gen = await generateQuestion(sessionId, offerId, language);
  const token = randomToken(24);
  const now = new Date();
  const request: OperatorRequest = {
    id: randomId('req', 10),
    token,
    offerId,
    createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + REQUEST_TTL_MS).toISOString(),
    status: 'open',
    questionEnglish: gen.english,
    questionLocal: gen.local,
    questionLanguage: language,
    askedForStay: { checkIn: '', checkOut: '' },
    stayMonths: 0,
    offerName: '',
    replyIds: [],
  };

  const { session } = await mutateSession(sessionId, (s) => {
    request.askedForStay = { checkIn: s.stay.checkIn, checkOut: s.stay.checkOut };
    request.stayMonths = computeStay(s.stay.checkIn, s.stay.checkOut).wholeMonths;
    request.offerName = s.offers[offerId].name;
    s.operatorRequests.push(request);
    s.history.push({
      id: randomId('h'),
      at: new Date().toISOString(),
      version: s.version + 1,
      type: 'question_sent',
      summary: `Question prepared for ${s.offers[offerId].name} in ${language === 'te-IN' ? 'Telugu' : language === 'hi-IN' ? 'Hindi' : 'English'}`,
      detail: gen.english,
    });
  });

  const pointer: OperatorPointer = {
    requestId: request.id,
    sessionId,
    offerId,
    expiresAt: request.expiresAt,
    createdAt: request.createdAt,
  };
  await getStore().putJSON(KEYS.operator(token), pointer);
  void session;
  return { request, token };
}

export interface OperatorView {
  offerName: string;
  stay: { checkIn: string; checkOut: string };
  stayText: string;
  questionLocal: string;
  questionEnglish: string;
  language: QuestionLanguage;
  expiresAt: string;
  expired: boolean;
  answered: boolean;
  reply?: { text: string; receivedAt: string; kind: string };
  synthetic?: boolean;
}

async function loadPointer(token: string): Promise<OperatorPointer | null> {
  if (!/^[A-Za-z0-9_-]{16,}$/.test(token)) return null;
  return getStore().getJSON<OperatorPointer>(KEYS.operator(token));
}

/** Operator-facing view: strictly scoped to the question, offer name and stay dates. */
export async function getOperatorView(token: string): Promise<OperatorView | null> {
  const ptr = await loadPointer(token);
  if (!ptr) return null;
  const session = await loadSession(ptr.sessionId);
  if (!session) return null;
  const req = session.operatorRequests.find((r) => r.id === ptr.requestId);
  if (!req) return null;
  const expired = Date.now() > new Date(req.expiresAt).getTime();
  const replies = session.replies.filter((r) => r.requestId === req.id);
  const last = replies[replies.length - 1];
  return {
    offerName: req.offerName,
    stay: req.askedForStay,
    stayText: `${formatDateShort(req.askedForStay.checkIn)} → ${formatDateShort(req.askedForStay.checkOut)} (${req.stayMonths} month${req.stayMonths === 1 ? '' : 's'})`,
    questionLocal: req.questionLocal,
    questionEnglish: req.questionEnglish,
    language: req.questionLanguage as QuestionLanguage,
    expiresAt: req.expiresAt,
    expired,
    answered: req.status === 'answered',
    reply: last ? { text: last.text, receivedAt: last.receivedAt, kind: last.kind } : undefined,
    synthetic: session.isSample,
  };
}

export interface SubmitReplyInput {
  token?: string;
  sessionId?: string;
  requestId?: string;
  text?: string;
  file?: { buffer: Buffer; filename: string; mime: string };
  /** Voice reply (≤ 30 s): transcribed with Sarvam Dictate and then treated like a written reply. */
  audio?: { buffer: Buffer; filename: string; mime: string };
  idempotencyKey?: string;
  channel: 'operator_link' | 'manual';
}

export async function submitOperatorReply(input: SubmitReplyInput): Promise<{ reply: OperatorReply; stale: boolean; revisionId: string | null; warnings: string[] }> {
  let sessionId: string;
  let requestId: string;

  if (input.channel === 'operator_link') {
    const ptr = await loadPointer(input.token ?? '');
    if (!ptr) throw new SessionValidationError('This link is not valid.');
    if (Date.now() > new Date(ptr.expiresAt).getTime()) throw new SessionValidationError('This link has expired. Ask the student to send a new one.');
    sessionId = ptr.sessionId;
    requestId = ptr.requestId;
  } else {
    if (!input.sessionId) throw new SessionValidationError('Missing session.');
    sessionId = input.sessionId;
    const s = await loadSession(sessionId);
    if (!s) throw new SessionNotFoundError();
    if (input.requestId) {
      requestId = input.requestId;
    } else {
      // Manual reply without a sent request: create a hidden manual request for the current stay.
      const created = await mutateSession(sessionId, (sess) => {
        const offerId = (input as { offerId?: OfferId }).offerId ?? 'A';
        const req: OperatorRequest = {
          id: randomId('req', 10),
          token: '',
          offerId,
          createdAt: new Date().toISOString(),
          expiresAt: new Date(Date.now() + REQUEST_TTL_MS).toISOString(),
          status: 'open',
          questionEnglish: '',
          questionLocal: '',
          questionLanguage: 'en-IN',
          askedForStay: { checkIn: sess.stay.checkIn, checkOut: sess.stay.checkOut },
          stayMonths: computeStay(sess.stay.checkIn, sess.stay.checkOut).wholeMonths,
          offerName: sess.offers[offerId].name,
          replyIds: [],
        };
        sess.operatorRequests.push(req);
        return req.id;
      });
      requestId = created.result;
    }
  }

  const session = await loadSession(sessionId);
  if (!session) throw new SessionNotFoundError();
  const req = session.operatorRequests.find((r) => r.id === requestId);
  if (!req) throw new SessionValidationError('Request not found.');

  // Idempotency: a retried submission returns the original reply.
  if (input.idempotencyKey) {
    const existing = session.replies.find((r) => r.requestId === requestId && r.idempotencyKey === input.idempotencyKey);
    if (existing) return { reply: existing, stale: existing.stale, revisionId: existing.revisionId ?? null, warnings: [] };
  }

  const tracker = newTracker();
  const warnings: string[] = [];
  let text = (input.text ?? '').trim();
  let voiceLanguage: string | null = null;
  if (input.audio) {
    try {
      const d = await dictateAudio({
        buffer: input.audio.buffer,
        filename: input.audio.filename,
        mime: input.audio.mime,
        languageCode: 'auto',
        mode: 'codemix',
        stylePreset: 'clean',
        contextText:
          'A paying-guest (PG) operator replying to a student who asked how much of their security deposit will be deducted if they leave on a given date.',
        tracker,
      });
      text = (d.text || d.transcript).trim();
      voiceLanguage = d.languageCode;
    } catch (e) {
      const msg = e instanceof Error ? e.message : '';
      throw new SessionValidationError(/30|length|long/i.test(msg) ? 'Keep voice replies under 30 seconds.' : 'Could not transcribe that recording. Please try again.');
    }
    if (!text) throw new SessionValidationError('We could not hear a reply in that recording. Please try again.');
  }
  if (!text && !input.file) throw new SessionValidationError('Write a reply or attach a revised written offer.');
  if (text.length > 4000) throw new SessionValidationError('Reply is too long (max 4000 characters).');

  let revisionId: string | null = null;
  let evidenceId: string | null = null;
  let kind: OperatorReply['kind'] = 'other';
  let kindExplanation = '';
  let prism: OperatorReply['prism'] = null;
  let translatedText: string | undefined;
  let language = 'en-IN';
  let deductionAmountPaise: number | null = null;
  let newClaims: Claim[] = [];

  if (input.file) {
    // A revised written offer (image/PDF) — goes through Document AI.
    const res = await addEvidence(sessionId, {
      offerId: req.offerId,
      kind: 'document',
      buffer: input.file.buffer,
      filename: input.file.filename,
      mime: input.file.mime,
      title: 'Revised written offer',
      asRevision: true,
      sourceKind: 'revised_offer',
      scopeOverride: { checkIn: req.askedForStay.checkIn, checkOut: req.askedForStay.checkOut },
      language: 'en-IN',
      speaker: 'operator',
    });
    revisionId = res.revisionId;
    evidenceId = res.evidenceId;
    warnings.push(...res.warnings);
    kind = 'revised_offer';
    kindExplanation = 'The operator sent a revised written offer. You choose whether to use it as the comparison basis.';
  } else {
    const cls = await classifyReply({ text, languageHint: voiceLanguage ?? undefined, tracker });
    kind = cls.kind;
    kindExplanation = cls.kindExplanation;
    prism = cls.prism ?? null;
    translatedText = cls.translatedText;
    language = cls.language;
    deductionAmountPaise = cls.deductionAmountPaise;
    if (kind === 'revised_offer') {
      // A written revision sent as text: record it as a revision scoped to the asked stay.
      const revId = randomId('rev', 10);
      const sessNow = await loadSession(sessionId);
      const minStay = sessNow?.claims.find((c) => c.offerId === req.offerId && c.term === 'minimum_stay' && c.active && c.basis !== 'promise');
      const lockMonths = minStay?.value.kind === 'months' ? minStay.value.months : req.stayMonths + 1;
      const rule = deductionAmountPaise === 0
        ? { kind: 'none' as const }
        : { kind: 'fixed_before_months' as const, months: Math.max(lockMonths, req.stayMonths + 1), amountPaise: deductionAmountPaise ?? 0 };
      if (deductionAmountPaise !== null) {
        newClaims = [
          buildClaim('early_exit_deduction', { kind: 'deduction_rule', rule }, {
            id: randomId('msg', 10),
            offerId: req.offerId,
            evidenceId: null,
            sourceKind: 'revised_offer',
            basis: 'revision',
            quote: text,
            quoteTranslation: translatedText,
            language,
            confidence: 0.85,
            speaker: 'operator',
            scope: { checkIn: req.askedForStay.checkIn, checkOut: req.askedForStay.checkOut },
            revisionId: revId,
            extractedBy: 'operator-reply',
            labelOverride: deductionAmountPaise === 0 ? 'Full deposit returned for this stay' : `${formatINR(deductionAmountPaise)} deducted from the deposit for this stay`,
          }),
        ];
        revisionId = revId;
      }
    } else if (kind === 'specific_claim' && deductionAmountPaise !== null) {
      const sessNow = await loadSession(sessionId);
      const minStay = sessNow?.claims.find((c) => c.offerId === req.offerId && c.term === 'minimum_stay' && c.active && c.basis !== 'promise');
      const lockMonths = minStay?.value.kind === 'months' ? minStay.value.months : req.stayMonths + 1;
      const rule =
        deductionAmountPaise === 0
          ? ({ kind: 'none' } as const)
          : ({ kind: 'fixed_before_months', months: Math.max(lockMonths, req.stayMonths + 1), amountPaise: deductionAmountPaise } as const);
      newClaims = [
        buildClaim('early_exit_deduction', { kind: 'deduction_rule', rule }, {
          id: randomId('msg', 10),
          offerId: req.offerId,
          evidenceId: null,
          sourceKind: 'operator_reply',
          basis: 'message',
          quote: text,
          quoteTranslation: translatedText,
          language,
          confidence: 0.8,
          speaker: 'operator',
          scope: { checkIn: req.askedForStay.checkIn, checkOut: req.askedForStay.checkOut },
          extractedBy: 'operator-reply',
          labelOverride:
            deductionAmountPaise === 0
              ? 'Operator message: full deposit returned (not in writing)'
              : `Operator message: ${formatINR(deductionAmountPaise)} deducted from the deposit (not in writing)`,
        }),
      ];
    }
  }

  // Persist the reply.
  const replyId = randomId('rep', 10);
  const { session: updated } = await mutateSession(sessionId, async (s) => {
    const rq = s.operatorRequests.find((r) => r.id === requestId);
    if (!rq) throw new SessionValidationError('Request not found.');
    if (input.idempotencyKey) {
      const dup = s.replies.find((r) => r.requestId === requestId && r.idempotencyKey === input.idempotencyKey);
      if (dup) return;
    }
    const stale = rq.askedForStay.checkIn !== s.stay.checkIn || rq.askedForStay.checkOut !== s.stay.checkOut;
    const reply: OperatorReply = {
      id: replyId,
      requestId,
      offerId: rq.offerId,
      receivedAt: new Date().toISOString(),
      channel: input.channel,
      kind,
      kindExplanation,
      prism,
      text: text || '(Revised written offer attached)',
      textTranslation: translatedText,
      language,
      deductionAmountPaise,
      revisionId,
      evidenceId,
      askedForStay: rq.askedForStay,
      stale,
      idempotencyKey: input.idempotencyKey,
    };
    s.replies.push(reply);
    rq.replyIds.push(replyId);
    rq.status = 'answered';

    if (revisionId && !s.revisions.some((r) => r.id === revisionId)) {
      // Text revision: create the revision record and claims.
      const claims = newClaims.map((c) => ({ ...c, revisionId }));
      s.claims.push(...claims);
      s.revisions.push({
        id: revisionId,
        offerId: rq.offerId,
        evidenceId: null,
        title: 'Revised written offer (message)',
        summary: claims[0]?.label ?? 'Revised terms',
        scope: { checkIn: rq.askedForStay.checkIn, checkOut: rq.askedForStay.checkOut },
        termsReplaced: ['early_exit_deduction'],
        claimIds: claims.map((c) => c.id),
        createdAt: new Date().toISOString(),
        sourceKind: 'operator_reply',
        rawText: text,
      });
    } else if (newClaims.length > 0) {
      s.claims.push(...newClaims);
    }

    const offerName = s.offers[rq.offerId].name;
    const what =
      kind === 'revised_offer'
        ? 'a revised written offer'
        : kind === 'specific_claim'
          ? deductionAmountPaise !== null
            ? `a specific claim: ${formatINR(deductionAmountPaise)} deduction`
            : 'a specific claim'
          : kind === 'vague'
            ? 'a vague reply that does not change the comparison'
            : kind === 'refusal'
              ? 'a refusal to answer'
              : 'a reply';
    s.history.push({
      id: randomId('h'),
      at: new Date().toISOString(),
      version: s.version + 1,
      type: 'reply_received',
      summary: `Reply from ${offerName} (${input.channel === 'manual' ? 'added by you' : 'operator link'}): ${what}${stale ? ' — for a different stay, not applied' : ''}`,
      detail: text.slice(0, 300),
    });
    if (revisionId) {
      s.history.push({
        id: randomId('h'),
        at: new Date().toISOString(),
        version: s.version + 1,
        type: 'revision_received',
        summary: `Revised written offer received for ${offerName} · not applied until you select it`,
      });
    }
    s.aiCalls.push(...tracker.calls);
    await refreshFindings(s);
  });

  const saved = updated.replies.find((r) => r.id === replyId) ?? updated.replies[updated.replies.length - 1];
  return { reply: saved, stale: saved.stale, revisionId: saved.revisionId ?? null, warnings };
}

/** Recomputes stale flags on every reply against the current stay. */
export function decorateReplies(session: SessionData): OperatorReply[] {
  return session.replies.map((r) => ({
    ...r,
    stale: r.askedForStay.checkIn !== session.stay.checkIn || r.askedForStay.checkOut !== session.stay.checkOut,
  }));
}

