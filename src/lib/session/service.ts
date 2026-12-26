import { createHash } from 'node:crypto';
import { KEYS, getStore } from '@/lib/store';
import { randomId } from '@/lib/ids';
import { ENGINE_VERSION, buildComparison } from '@/lib/engine/compare';
import { buildComparisonInput } from '@/lib/engine/explain';
import { computeStay, formatDateShort, isValidISODate } from '@/lib/engine/dates';
import type {
  AiCallRecord,
  Claim,
  ClaimScope,
  ClaimValue,
  ComparisonResult,
  EvidenceItem,
  HistoryEntry,
  OfferId,
  OfferProfile,
  Revision,
  SessionData,
  SourceKind,
  TermKey,
} from '@/lib/engine/types';
import { newTracker, type Tracker } from '@/lib/sarvam/client';
import { extractDocumentRaw, documentResultToClaims, type DocumentPipelineResult, type RevisionDraft } from '@/lib/pipeline/document';
import type { DocAiExtractResult } from '@/lib/sarvam/docai';
import { runVoicePipeline } from '@/lib/pipeline/voice';
import { extractClaimsFromText } from '@/lib/pipeline/text';
import { analyzeOffer } from '@/lib/pipeline/analyze';
import { triageDocumentImage, type TriageResult } from '@/lib/pipeline/triage';
import { identifyLanguage, translateText, numbersPreserved, type IndicLanguageCode } from '@/lib/sarvam/translate';
import { basisForSource, buildClaim, claimLabel, deductionLabel } from '@/lib/pipeline/claims';
import { formatINR } from '@/lib/engine/money';

export class SessionNotFoundError extends Error {
  constructor() {
    super('Session not found');
    this.name = 'SessionNotFoundError';
  }
}
export class SessionValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SessionValidationError';
  }
}

function sha256(buf: Buffer | string): string {
  return createHash('sha256').update(buf).digest('hex');
}

export function getComparison(session: SessionData): ComparisonResult {
  return buildComparison(buildComparisonInput(session));
}

// ---------------- Create / load / mutate ----------------

export async function createSession(opts: {
  stay: { checkIn: string; checkOut: string; city?: string };
  offers?: Partial<Record<OfferId, Partial<OfferProfile>>>;
  isSample?: boolean;
  sampleId?: string;
}): Promise<SessionData> {
  const stay = opts.stay;
  if (!isValidISODate(stay.checkIn) || !isValidISODate(stay.checkOut)) {
    throw new SessionValidationError('Please provide valid check-in and check-out dates.');
  }
  try {
    const m = computeStay(stay.checkIn, stay.checkOut);
    if (m.totalDays > 365 * 3) throw new SessionValidationError('Stays longer than 3 years are not supported.');
  } catch (e) {
    if (e instanceof SessionValidationError) throw e;
    throw new SessionValidationError('Check-out must be after check-in.');
  }

  const now = new Date().toISOString();
  const id = randomId('ses', 18);
  const session: SessionData = {
    id,
    schemaVersion: 1,
    createdAt: now,
    updatedAt: now,
    version: 1,
    isSample: !!opts.isSample,
    sampleId: opts.sampleId,
    stay: { checkIn: stay.checkIn, checkOut: stay.checkOut, city: stay.city },
    offers: {
      A: { id: 'A', name: opts.offers?.A?.name?.trim() || 'PG A', location: opts.offers?.A?.location, synthetic: opts.offers?.A?.synthetic },
      B: { id: 'B', name: opts.offers?.B?.name?.trim() || 'PG B', location: opts.offers?.B?.location, synthetic: opts.offers?.B?.synthetic },
    },
    evidence: [],
    claims: [],
    revisions: [],
    resolutions: {},
    selectedRevision: {},
    findings: [],
    operatorRequests: [],
    replies: [],
    history: [],
    aiCalls: [],
    engineVersion: ENGINE_VERSION,
  };
  session.history.push({
    id: randomId('h'),
    at: now,
    type: 'session_created',
    summary: `Comparison started for ${formatDateShort(stay.checkIn)} → ${formatDateShort(stay.checkOut)}`,
    version: 1,
  });
  await getStore().putJSON(KEYS.session(id), session);
  return session;
}

export async function loadSession(id: string): Promise<SessionData | null> {
  if (!/^ses_[A-Za-z0-9_-]{10,}$/.test(id)) return null;
  return getStore().getJSON<SessionData>(KEYS.session(id));
}

export async function loadSessionWithEtag(id: string): Promise<{ session: SessionData; etag: string } | null> {
  if (!/^ses_[A-Za-z0-9_-]{10,}$/.test(id)) return null;
  const r = await getStore().getJSONWithEtag<SessionData>(KEYS.session(id));
  return r ? { session: r.value, etag: r.etag } : null;
}

function addHistory(session: SessionData, entry: Omit<HistoryEntry, 'id' | 'at' | 'version'>): void {
  session.history.push({
    id: randomId('h'),
    at: new Date().toISOString(),
    version: session.version + 1,
    ...entry,
  });
}

function appendCalls(session: SessionData, calls: AiCallRecord[]): void {
  if (calls.length === 0) return;
  session.aiCalls.push(...calls);
  // Keep a bounded audit trail.
  if (session.aiCalls.length > 400) session.aiCalls = session.aiCalls.slice(-400);
}

/** Read-modify-write with optimistic concurrency (ETag / version) and bounded retries. */
export async function mutateSession<T>(
  id: string,
  fn: (session: SessionData) => T | Promise<T>,
  opts: { maxAttempts?: number } = {},
): Promise<{ session: SessionData; result: T }> {
  const store = getStore();
  const maxAttempts = opts.maxAttempts ?? 4;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const loaded = await loadSessionWithEtag(id);
    if (!loaded) throw new SessionNotFoundError();
    const { session, etag } = loaded;
    const result = await fn(session);
    session.version += 1;
    session.updatedAt = new Date().toISOString();
    const saved = await store.putJSONIfMatch(KEYS.session(id), session, etag);
    if (saved.ok) return { session, result };
    await new Promise((r) => setTimeout(r, 80 + attempt * 120));
  }
  throw new Error('The comparison was updated elsewhere at the same time. Please try again.');
}

// ---------------- Evidence ----------------

export interface AddEvidenceInput {
  offerId: OfferId;
  kind: 'voice' | 'document' | 'text';
  title?: string;
  text?: string;
  language?: string;
  buffer?: Buffer;
  filename?: string;
  mime?: string;
  synthetic?: boolean;
  asRevision?: boolean;
  sourceKind?: SourceKind;
  scopeOverride?: ClaimScope;
  cacheable?: boolean;
  speaker?: 'operator' | 'student' | 'unknown';
  qualityNote?: string;
}

export interface AddEvidenceResult {
  evidenceId: string;
  revisionId: string | null;
  warnings: string[];
  claimsAdded: number;
  processingMode: 'live' | 'cached';
}

const MAX_TEXT_CHARS = 20_000;

export async function addEvidence(sessionId: string, input: AddEvidenceInput): Promise<AddEvidenceResult> {
  const existing = await loadSession(sessionId);
  if (!existing) throw new SessionNotFoundError();
  const offerName = existing.offers[input.offerId]?.name;
  if (!offerName) throw new SessionValidationError('Unknown offer');

  const store = getStore();
  const tracker = newTracker();
  const evidenceId = randomId('ev', 10);
  const now = new Date().toISOString();
  const warnings: string[] = [];
  let processingMode: 'live' | 'cached' = 'live';
  const sourceKind: SourceKind = input.sourceKind ?? (input.kind === 'voice' ? 'voice' : input.kind === 'document' ? (input.asRevision ? 'revised_offer' : 'document') : 'listing');
  const title = (input.title ?? '').trim() || input.filename || (input.kind === 'voice' ? 'Voice note' : input.kind === 'document' ? 'Document' : 'Listing text');
  if (input.qualityNote) warnings.push(input.qualityNote);

  let claims: Claim[] = [];
  let revision: Revision | null = null;
  const evidence: EvidenceItem = {
    id: evidenceId,
    offerId: input.offerId,
    kind: input.kind,
    sourceKind,
    title,
    filename: input.filename,
    mime: input.mime,
    sizeBytes: input.buffer?.length,
    language: input.language,
    processing: { mode: 'live', processedAt: now },
    createdAt: now,
    synthetic: input.synthetic,
    qualityNote: input.qualityNote,
  };
  let mediaName = '';
  let mediaContentType = input.mime ?? 'application/octet-stream';

  if (input.kind === 'voice') {
    if (!input.buffer || input.buffer.length === 0) throw new SessionValidationError('The audio file is empty.');
    const hash = sha256(input.buffer);
    const ext = (input.filename?.split('.').pop() ?? 'wav').toLowerCase().replace(/[^a-z0-9]/g, '') || 'wav';
    mediaName = `${evidenceId}.${ext}`;
    await store.putBinary(KEYS.media(sessionId, evidenceId, mediaName), input.buffer, mediaContentType);
    const cached = input.cacheable !== false ? await store.getJSON<CachedVoice>(KEYS.cacheVoice(hash)) : null;
    if (cached) {
      processingMode = 'cached';
      evidence.processing = {
        mode: 'cached',
        model: cached.model,
        processedAt: cached.processedAt,
        cachedFrom: cached.processedAt,
        note: `Identical audio was transcribed live on ${formatDateShort(cached.processedAt.slice(0, 10))}. Transcription reused; claim extraction ran live.`,
      };
      evidence.transcript = cached.transcript;
      evidence.transcriptTranslation = cached.transcriptTranslation;
      evidence.words = cached.words;
      evidence.language = cached.language;
      evidence.durationSec = cached.durationSec;
      const ex = await extractClaimsFromText({
        offerId: input.offerId,
        offerName,
        evidenceId,
        sourceKind: 'voice',
        originalText: cached.transcript,
        translation: cached.transcriptTranslation,
        language: cached.language,
        words: cached.words,
        speaker: input.speaker ?? 'operator',
        tracker,
      });
      claims = ex.claims.map((c) =>
        c.startSec === null || c.endSec === null
          ? { ...c, startSec: 0, endSec: cached.durationSec ?? 0, lowConfidence: true }
          : c,
      );
      warnings.push(...ex.warnings);
    } else {
      const result = await runVoicePipeline({
        buffer: input.buffer,
        filename: input.filename ?? 'voice.wav',
        mime: input.mime ?? 'audio/wav',
        offerId: input.offerId,
        offerName,
        evidenceId,
        languageCode: (input.language as IndicLanguageCode | undefined) ?? 'te-IN',
        tracker,
      });
      claims = result.claims;
      warnings.push(...result.warnings);
      evidence.transcript = result.transcript;
      evidence.transcriptTranslation = result.transcriptTranslation;
      evidence.words = result.words;
      evidence.language = result.language;
      evidence.durationSec = result.durationSec;
      evidence.processing = { mode: 'live', model: 'saaras:v4 + sarvam-105b', processedAt: new Date().toISOString() };
      if (input.cacheable !== false) {
        const cache: CachedVoice = {
          transcript: result.transcript,
          transcriptTranslation: result.transcriptTranslation,
          words: result.words,
          language: result.language,
          durationSec: result.durationSec,
          processedAt: new Date().toISOString(),
          model: 'saaras:v4',
        };
        await store.putJSON(KEYS.cacheVoice(hash), cache);
      }
    }
  } else if (input.kind === 'document') {
    if (!input.buffer || input.buffer.length === 0) throw new SessionValidationError('The document file is empty.');
    const hash = sha256(input.buffer);
    const ext = (input.filename?.split('.').pop() ?? 'png').toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
    mediaName = `${evidenceId}.${ext}`;
    mediaContentType = input.mime ?? (ext === 'pdf' ? 'application/pdf' : ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : 'image/png');
    await store.putBinary(KEYS.media(sessionId, evidenceId, mediaName), input.buffer, mediaContentType);

    let raw: DocAiExtractResult | null = input.cacheable !== false ? await store.getJSON<CachedDoc>(KEYS.cacheDoc(hash)) : null;
    let cachedFrom: string | null = null;
    let triage: TriageResult | null = null;
    let triageFromCache = false;
    if (raw) {
      cachedFrom = (raw as CachedDoc).processedAt ?? null;
      processingMode = 'cached';
      if ((raw as CachedDoc).triage !== undefined) {
        triage = (raw as CachedDoc).triage ?? null;
        triageFromCache = true;
      }
    } else {
      raw = await extractDocumentRaw({
        buffer: input.buffer,
        filename: input.filename ?? 'document.png',
        mime: mediaContentType,
        tracker,
        language: input.language,
      });
      if (input.cacheable !== false) {
        const toCache: CachedDoc = { result: raw.result, annotations: raw.annotations, usage: raw.usage, jobId: raw.jobId, processedAt: new Date().toISOString() };
        await store.putJSON(KEYS.cacheDoc(hash), toCache);
      }
    }
    // Clef triage (image documents only): document kind + legibility. Cached with the extraction.
    if (!triageFromCache) {
      triage = await triageDocumentImage({ buffer: input.buffer, mime: mediaContentType, tracker });
      if (input.cacheable !== false && triage && raw) {
        try {
          await store.putJSON(KEYS.cacheDoc(hash), { result: raw.result, annotations: raw.annotations, usage: raw.usage, jobId: raw.jobId, processedAt: cachedFrom ?? new Date().toISOString(), triage });
        } catch {
          // non-fatal cache update
        }
      }
    }

    const docRes = { result: raw.result, annotations: raw.annotations, usage: raw.usage ?? {}, jobId: raw.jobId ?? '' };
    const revisionId = input.asRevision ? randomId('rev', 10) : undefined;
    // If Document AI did not call it a revision but Clef clearly does, treat it as a revision.
    const clefSaysRevision = !input.asRevision && !!triage && triage.docKind === 'revised_offer' && triage.docKindProb >= 0.75;
    const effectiveRevisionId = revisionId ?? (clefSaysRevision ? randomId('rev', 10) : undefined);
    const norm: DocumentPipelineResult = documentResultToClaims(docRes, {
      offerId: input.offerId,
      evidenceId,
      revisionId: effectiveRevisionId,
      scopeOverride: input.scopeOverride,
      language: input.language,
      forceRevision: input.asRevision || clefSaysRevision,
      forceRevisionTerms: ['early_exit_deduction'],
      fallbackStay: { checkIn: existing.stay.checkIn, checkOut: existing.stay.checkOut },
    });
    if (clefSaysRevision) {
      warnings.push(`Clef classified this image as a revised written offer (${Math.round(triage!.docKindProb * 100)}%). It is treated as a revision you can choose to apply.`);
    }
    if (triage) {
      evidence.triage = {
        model: triage.model,
        docKind: triage.docKind,
        docKindProb: triage.docKindProb,
        probabilities: triage.probabilities,
        legibleProb: triage.legibleProb,
        at: triage.at,
      };
      if (triage.legibleProb !== null && triage.legibleProb < 0.35) {
        const note = `Clef estimates this photo is hard to read (legibility ${Math.round(triage.legibleProb * 100)}%). Check each extracted value against the original.`;
        warnings.push(note);
        if (!evidence.qualityNote) evidence.qualityNote = note;
      }
    }
    claims = norm.claims;
    warnings.push(...norm.warnings);
    evidence.pageCount = Math.max(1, raw.usage?.pages_processed ?? 1);
    evidence.language = input.language ?? 'en-IN';
    if (cachedFrom) {
      evidence.processing = {
        mode: 'cached',
        model: 'document-ai-extract',
        processedAt: cachedFrom,
        cachedFrom,
        note: `Identical file was extracted live on ${formatDateShort(cachedFrom.slice(0, 10))}. Extraction reused; analysis ran live.`,
      };
    } else {
      evidence.processing = { mode: 'live', model: 'document-ai-extract', processedAt: new Date().toISOString() };
    }
    if (norm.isRevision) {
      const draft: RevisionDraft = norm.revision ?? {
        title: 'Revised written offer',
        summary: 'Revised written terms',
        scope: input.scopeOverride ?? {},
        termsReplaced: ['early_exit_deduction'],
      };
      const rid = revisionId ?? randomId('rev', 10);
      // Ensure claims carry the revision id.
      claims = claims.map((c) => ({ ...c, revisionId: rid }));
      revision = {
        id: rid,
        offerId: input.offerId,
        evidenceId,
        title: draft.title,
        summary: draft.summary,
        scope: draft.scope,
        termsReplaced: draft.termsReplaced,
        claimIds: claims.map((c) => c.id),
        createdAt: new Date().toISOString(),
        sourceKind: 'revised_offer',
        rawText: draft.rawText,
      };
    }
    evidence.sourceKind = norm.isRevision ? 'revised_offer' : sourceKind;
  } else {
    // Text evidence (listing or pasted message).
    const rawText = (input.text ?? '').trim();
    if (!rawText) throw new SessionValidationError('Paste some listing or message text first.');
    if (rawText.length > MAX_TEXT_CHARS) throw new SessionValidationError(`Text is too long (max ${MAX_TEXT_CHARS} characters).`);
    let language = input.language;
    if (!language) {
      const lid = await identifyLanguage(rawText, tracker);
      language = lid.languageCode ?? 'en-IN';
    }
    let translation: string | undefined;
    if (language !== 'en-IN') {
      try {
        const tr = await translateText({ input: rawText, source: language as IndicLanguageCode, target: 'en-IN', tracker });
        translation = tr.translatedText;
        if (!numbersPreserved(rawText, translation)) {
          warnings.push('The English translation changed a number. The original text is kept alongside.');
        }
      } catch {
        warnings.push('Translation to English was unavailable. The original text is shown as pasted.');
      }
    }
    evidence.text = rawText;
    evidence.textTranslation = translation;
    evidence.language = language;
    evidence.processing = { mode: 'live', model: 'sarvam-105b', processedAt: new Date().toISOString() };
    const ex = await extractClaimsFromText({
      offerId: input.offerId,
      offerName,
      evidenceId,
      sourceKind: 'listing',
      originalText: rawText,
      translation,
      language,
      speaker: 'unknown',
      tracker,
    });
    claims = ex.claims;
    warnings.push(...ex.warnings);
  }

  // Merge into the session atomically, then re-run analysis for this offer.
  const analysis = await mutateSession(sessionId, async (session) => {
    session.evidence.push(evidence);
    session.claims.push(...claims);
    if (revision) session.revisions.push(revision);
    addHistory(session, {
      type: 'evidence_added',
      summary: `${input.kind === 'voice' ? 'Voice note' : input.kind === 'document' ? (revision ? 'Revised written offer' : 'Document') : 'Listing text'} added to ${session.offers[input.offerId].name} · ${claims.length} term${claims.length === 1 ? '' : 's'} extracted${processingMode === 'cached' ? ' (cached extraction)' : ''}`,
      detail: title,
    });
    if (revision) {
      addHistory(session, {
        type: 'revision_received',
        summary: `Revised written offer received for ${session.offers[input.offerId].name}: ${revision.summary}`,
        detail: 'Not applied yet — you choose whether to use it as the comparison basis.',
      });
    }
    appendCalls(session, tracker.calls);
    await refreshFindings(session);
    return { ok: true };
  });

  return {
    evidenceId,
    revisionId: revision?.id ?? null,
    warnings,
    claimsAdded: analysis.session.claims.filter((c) => c.evidenceId === evidenceId).length,
    processingMode,
  };
}

interface CachedVoice {
  transcript: string;
  transcriptTranslation?: string;
  words: EvidenceItem['words'];
  language: string;
  durationSec: number | null;
  processedAt: string;
  model: string;
}

interface CachedDoc {
  result: Record<string, unknown>;
  annotations: DocAiExtractResult['annotations'];
  usage: DocAiExtractResult['usage'];
  jobId: string;
  processedAt: string;
  triage?: TriageResult | null;
}

/** Recomputes conflict findings for both offers and stores them on the session. */
export async function refreshFindings(session: SessionData): Promise<void> {
  const tracker: Tracker = newTracker();
  const findings = [];
  for (const offerId of ['A', 'B'] as const) {
    const selectedRevId = session.selectedRevision[offerId] ?? null;
    const selectedRev = selectedRevId ? session.revisions.find((r) => r.id === selectedRevId) : null;
    const f = await analyzeOffer({
      offerId,
      offerName: session.offers[offerId].name,
      claims: session.claims.filter((c) => c.offerId === offerId),
      selectedRevisionId: selectedRevId,
      replacedTerms: selectedRev?.termsReplaced,
      stay: { checkIn: session.stay.checkIn, checkOut: session.stay.checkOut },
      tracker,
    });
    findings.push(...f);
  }
  session.findings = findings;
  appendCalls(session, tracker.calls);
}

// ---------------- Stay, offers, corrections, revisions ----------------

export async function setStay(sessionId: string, stay: { checkIn: string; checkOut: string; city?: string }): Promise<SessionData> {
  if (!isValidISODate(stay.checkIn) || !isValidISODate(stay.checkOut)) {
    throw new SessionValidationError('Please provide valid dates.');
  }
  try {
    computeStay(stay.checkIn, stay.checkOut);
  } catch {
    throw new SessionValidationError('Check-out must be after check-in.');
  }
  const { session } = await mutateSession(sessionId, async (s) => {
    const prev = { ...s.stay };
    if (prev.checkIn === stay.checkIn && prev.checkOut === stay.checkOut && (stay.city === undefined || stay.city === prev.city)) return;
    s.stay = { checkIn: stay.checkIn, checkOut: stay.checkOut, city: stay.city ?? prev.city };
    addHistory(s, {
      type: 'stay_changed',
      summary: `Stay changed: ${formatDateShort(prev.checkIn)} → ${formatDateShort(prev.checkOut)} became ${formatDateShort(stay.checkIn)} → ${formatDateShort(stay.checkOut)}`,
    });
    await refreshFindings(s);
  });
  return session;
}

export async function renameOffer(sessionId: string, offerId: OfferId, patch: { name?: string; location?: string }): Promise<SessionData> {
  const { session } = await mutateSession(sessionId, (s) => {
    const prev = s.offers[offerId];
    const name = patch.name?.trim() || prev.name;
    if (name.length > 60) throw new SessionValidationError('Offer name is too long.');
    s.offers[offerId] = { ...prev, name, location: patch.location?.trim() ?? prev.location };
    if (name !== prev.name) {
      addHistory(s, { type: 'offer_renamed', summary: `PG ${offerId} renamed from "${prev.name}" to "${name}"` });
    }
  });
  return session;
}

export async function deleteSession(sessionId: string): Promise<void> {
  const store = getStore();
  const session = await loadSession(sessionId);
  if (!session) return;
  // Remove operator and share tokens that point at this session.
  for (const req of session.operatorRequests) await store.deleteKey(KEYS.operator(req.token));
  await store.deletePrefix(KEYS.sessionPrefix(sessionId));
  await store.deleteKey(KEYS.session(sessionId));
}

export async function removeEvidence(sessionId: string, evidenceId: string): Promise<SessionData> {
  const { session } = await mutateSession(sessionId, async (s) => {
    const ev = s.evidence.find((e) => e.id === evidenceId);
    if (!ev) throw new SessionValidationError('Evidence not found.');
    s.evidence = s.evidence.filter((e) => e.id !== evidenceId);
    const removedClaimIds = new Set(s.claims.filter((c) => c.evidenceId === evidenceId).map((c) => c.id));
    s.claims = s.claims.filter((c) => c.evidenceId !== evidenceId);
    s.revisions = s.revisions.filter((r) => r.evidenceId !== evidenceId);
    for (const offerId of ['A', 'B'] as const) {
      if (s.resolutions[offerId]) {
        for (const [term, cid] of Object.entries(s.resolutions[offerId]!)) {
          if (removedClaimIds.has(cid!)) delete s.resolutions[offerId]![term as TermKey];
        }
      }
      if (s.selectedRevision[offerId] && !s.revisions.some((r) => r.id === s.selectedRevision[offerId])) {
        s.selectedRevision[offerId] = null;
      }
    }
    addHistory(s, { type: 'evidence_removed', summary: `Removed evidence "${ev.title}" from ${s.offers[ev.offerId].name}` });
    await refreshFindings(s);
  });
  return session;
}

/** Student correction: supersedes the previous claim(s) for that term on the offer's written side. */
export async function correctClaim(
  sessionId: string,
  input: { offerId: OfferId; term: TermKey; value: ClaimValue; note?: string },
): Promise<SessionData> {
  const { session } = await mutateSession(sessionId, async (s) => {
    if (!s.offers[input.offerId]) throw new SessionValidationError('Unknown offer.');
    const previous = s.claims.filter((c) => c.offerId === input.offerId && c.term === input.term && c.active && c.basis !== 'promise' && c.basis !== 'revision');
    const prevIds = new Set(previous.map((c) => c.id));
    for (const c of s.claims) {
      if (prevIds.has(c.id)) c.active = false;
    }
    const newClaim = buildClaim(input.term, input.value, {
      id: randomId('usr', 10),
      offerId: input.offerId,
      evidenceId: null,
      sourceKind: 'user',
      basis: 'user',
      quote: input.note?.trim() || 'Entered by you',
      confidence: 1,
      speaker: 'student',
      extractedBy: 'user',
      labelOverride: claimLabel(input.value),
    });
    s.claims.push(newClaim);
    // A correction settles the dispute for this term (the student's value is now the chosen basis).
    s.resolutions[input.offerId] = { ...(s.resolutions[input.offerId] ?? {}), [input.term]: newClaim.id };
    addHistory(s, {
      type: 'claim_corrected',
      summary: `You corrected ${termName(input.term)} for ${s.offers[input.offerId].name} to "${newClaim.label}"`,
      detail: input.note?.trim() || 'Marked as your assumption — not verified against a source.',
    });
    await refreshFindings(s);
  });
  return session;
}

/** Clears a student resolution so competing evidence claims apply again. */
export async function clearResolution(sessionId: string, offerId: OfferId, term: TermKey): Promise<SessionData> {
  const { session } = await mutateSession(sessionId, async (s) => {
    if (s.resolutions[offerId]) delete s.resolutions[offerId]![term];
    // Deactivate user claims for this term when reverting.
    for (const c of s.claims) {
      if (c.offerId === offerId && c.term === term && c.basis === 'user' && c.active) c.active = false;
    }
    addHistory(s, { type: 'claim_corrected', summary: `Reverted your override for ${termName(term)} on ${s.offers[offerId].name}` });
    await refreshFindings(s);
  });
  return session;
}

/** Student chooses one existing evidence claim as the basis for a disputed term. */
export async function chooseClaim(sessionId: string, offerId: OfferId, term: TermKey, claimId: string): Promise<SessionData> {
  const { session } = await mutateSession(sessionId, async (s) => {
    const claim = s.claims.find((c) => c.id === claimId && c.offerId === offerId && c.term === term && c.active);
    if (!claim) throw new SessionValidationError('That claim is no longer available.');
    s.resolutions[offerId] = { ...(s.resolutions[offerId] ?? {}), [term]: claimId };
    addHistory(s, {
      type: 'claim_corrected',
      summary: `You chose "${claim.label}" from the ${basisForSource(claim.sourceKind)} as the basis for ${termName(term)} on ${s.offers[offerId].name}`,
      detail: 'Competing evidence is preserved and you can switch back at any time.',
    });
    await refreshFindings(s);
  });
  return session;
}

/** Adds a user assumption that no other fees apply. */
export async function assumeNoOtherFees(sessionId: string, offerId: OfferId): Promise<SessionData> {
  return correctClaim(sessionId, {
    offerId,
    term: 'other_fees',
    value: { kind: 'fees', fees: { items: [], noOtherFees: true } },
    note: 'You assumed no other fees apply (not confirmed by a source).',
  });
}

export async function selectRevision(sessionId: string, offerId: OfferId, revisionId: string | null): Promise<SessionData> {
  const { session } = await mutateSession(sessionId, async (s) => {
    if (revisionId) {
      const rev = s.revisions.find((r) => r.id === revisionId && r.offerId === offerId);
      if (!rev) throw new SessionValidationError('Revision not found.');
      s.selectedRevision[offerId] = revisionId;
      // Choosing a revision settles the terms it replaces.
      const res = { ...(s.resolutions[offerId] ?? {}) };
      for (const [term] of Object.entries(res)) delete res[term as TermKey];
      s.resolutions[offerId] = res;
      addHistory(s, {
        type: 'revision_selected',
        summary: `Now comparing ${s.offers[offerId].name} using the revised written offer: ${rev.summary}`,
        detail: 'Original evidence is preserved and can be restored at any time.',
      });
    } else {
      s.selectedRevision[offerId] = null;
      addHistory(s, {
        type: 'revision_unselected',
        summary: `Stopped using the revised written offer for ${s.offers[offerId].name}; original terms apply again`,
      });
    }
    await refreshFindings(s);
  });
  return session;
}

export function termName(term: TermKey): string {
  switch (term) {
    case 'rent':
      return 'monthly rent';
    case 'deposit':
      return 'security deposit';
    case 'early_exit_deduction':
      return 'early-exit deposit deduction';
    case 'minimum_stay':
      return 'minimum stay';
    case 'notice_period':
      return 'notice period';
    case 'other_fees':
      return 'other charges';
  }
}

export { deductionLabel, basisForSource, formatINR };
