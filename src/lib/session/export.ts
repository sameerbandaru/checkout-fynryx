import { KEYS, getStore } from '@/lib/store';
import { randomToken } from '@/lib/ids';
import { ENGINE_VERSION } from '@/lib/engine/compare';
import { buildComparisonInput, deductionWhatIf } from '@/lib/engine/explain';
import { buildComparison } from '@/lib/engine/compare';
import { computeStay, formatDateShort, formatDuration } from '@/lib/engine/dates';
import { formatINR } from '@/lib/engine/money';
import type { Claim, ComparisonResult, SessionData } from '@/lib/engine/types';
import { getComparison, loadSession, SessionNotFoundError } from './service';

export interface ShareSnapshot {
  token: string;
  createdAt: string;
  version: number;
  engineVersion: string;
  isSample: boolean;
  stay: { checkIn: string; checkOut: string; duration: string; city?: string };
  offers: { A: { name: string; location?: string }; B: { name: string; location?: string } };
  comparison: ComparisonResult;
  findings: SessionData['findings'];
  claims: Array<Pick<Claim, 'id' | 'offerId' | 'term' | 'basis' | 'label' | 'quote' | 'quoteTranslation' | 'language' | 'sourceKind' | 'confidence' | 'page' | 'startSec' | 'endSec' | 'active' | 'scope'>>;
  revisions: Array<{ id: string; offerId: string; title: string; summary: string; scope: SessionData['revisions'][number]['scope']; selected: boolean; createdAt: string }>;
  history: Array<{ at: string; type: string; summary: string; version: number }>;
  assumptions: string[];
  outstandingQuestions: string[];
  disclaimer: string;
  aiSummary: { calls: number; estCostInr: number };
}

const DISCLAIMER =
  'CHECKOUT compares the terms you provide. It is not legal advice and cannot establish whether a clause is legally enforceable or guarantee that a deposit will be refunded. Figures are projections based on the stated terms and assumptions.';

export function collectAssumptions(session: SessionData, comparison: ComparisonResult): string[] {
  const out = new Set<string>();
  for (const id of ['A', 'B'] as const) {
    for (const s of comparison.offers[id].scenarios) {
      for (const a of s.cost.assumptions) out.add(`${session.offers[id].name}: ${a}`);
    }
  }
  const notice = session.claims.find((c) => c.term === 'notice_period' && c.active);
  if (notice) {
    out.add(`Notice period is assumed to be served (${notice.label}). No source attaches a fee to notice in this comparison.`);
  }
  if (session.isSample) {
    out.add('Sample data: all people, properties and documents are fictional and synthetic.');
  }
  return [...out];
}

export function collectOutstandingQuestions(session: SessionData, comparison: ComparisonResult): string[] {
  const out: string[] = [];
  if (comparison.decisive) {
    out.push(
      `${session.offers[comparison.decisive.offerId].name}: how much of the deposit will be deducted in total for this stay? (Break-even: ${formatINR(comparison.decisive.thresholdPaise)}.)`,
    );
  }
  for (const id of ['A', 'B'] as const) {
    for (const s of comparison.offers[id].scenarios) {
      for (const m of s.cost.missing) {
        if (!out.some((q) => q.includes(session.offers[id].name) && q.includes(m.term.replace(/_/g, ' ')))) {
          out.push(`${session.offers[id].name}: ${m.reason}`);
        }
      }
    }
  }
  if (comparison.status === 'winner' && comparison.unresolvedTerms.length === 0 && out.length === 0) {
    out.push('No outstanding questions for this stay — every stated term is consistent.');
  }
  return [...new Set(out)];
}

/** Redacted, shareable snapshot: no raw recordings, no private media links, no personal details, no operator tokens. */
export function buildShareSnapshot(session: SessionData, token: string): ShareSnapshot {
  const comparison = buildComparison(buildComparisonInput(session));
  const calls = session.aiCalls.filter((c) => c.service !== 'document-ai' || c.latencyMs > 0);
  const revSelected = session.selectedRevision;
  return {
    token,
    createdAt: new Date().toISOString(),
    version: session.version,
    engineVersion: ENGINE_VERSION,
    isSample: session.isSample,
    stay: {
      checkIn: session.stay.checkIn,
      checkOut: session.stay.checkOut,
      duration: formatDuration(comparison.stayMath),
      city: session.stay.city,
    },
    offers: {
      A: { name: session.offers.A.name, location: session.offers.A.location },
      B: { name: session.offers.B.name, location: session.offers.B.location },
    },
    comparison,
    findings: session.findings,
    claims: session.claims
      .filter((c) => c.active)
      .map((c) => ({
        id: c.id,
        offerId: c.offerId,
        term: c.term,
        basis: c.basis,
        label: c.label,
        quote: c.quote,
        quoteTranslation: c.quoteTranslation,
        language: c.language,
        sourceKind: c.sourceKind,
        confidence: c.confidence,
        page: c.page,
        startSec: c.startSec,
        endSec: c.endSec,
        active: c.active,
        scope: c.scope,
      })),
    revisions: session.revisions.map((r) => ({
      id: r.id,
      offerId: r.offerId,
      title: r.title,
      summary: r.summary,
      scope: r.scope,
      selected: revSelected[r.offerId] === r.id,
      createdAt: r.createdAt,
    })),
    history: session.history.map((h) => ({ at: h.at, type: h.type, summary: h.summary, version: h.version })),
    assumptions: collectAssumptions(session, comparison),
    outstandingQuestions: collectOutstandingQuestions(session, comparison),
    disclaimer: DISCLAIMER,
    aiSummary: { calls: calls.length, estCostInr: Math.round(calls.reduce((a, c) => a + c.estCostInr, 0) * 100) / 100 },
  };
}

export async function createShareLink(sessionId: string): Promise<{ token: string; snapshot: ShareSnapshot }> {
  const session = await loadSession(sessionId);
  if (!session) throw new SessionNotFoundError();
  const token = randomToken(18);
  const snapshot = buildShareSnapshot(session, token);
  await getStore().putJSON(KEYS.share(token), snapshot);
  return { token, snapshot };
}

export async function loadShareSnapshot(token: string): Promise<ShareSnapshot | null> {
  if (!/^[A-Za-z0-9_-]{16,}$/.test(token)) return null;
  return getStore().getJSON<ShareSnapshot>(KEYS.share(token));
}

export interface ExportDocument {
  title: string;
  generatedAt: string;
  appVersion: string;
  engineVersion: string;
  version: number;
  isSample: boolean;
  stay: { checkIn: string; checkOut: string; checkOutLabel: string; duration: string; city?: string };
  offers: SessionData['offers'];
  decision: {
    status: ComparisonResult['status'];
    summary: string;
    pairs: ComparisonResult['pairs'];
    decisive: ComparisonResult['decisive'];
    noQuestionReason: string | null;
    dependableWinner?: string;
    marginRange?: { minPaise: number; maxPaise: number };
  };
  itemized: Record<'A' | 'B', Array<{ scenario: string; label: string; rent: number | null; fees: number | null; deduction: number | null; net: number | null; upfront: number | null; deposit: number | null; depositReturn: number | null; missing: string[]; notes: string[]; assumptions: string[] }>>;
  evidence: Array<{ id: string; offerId: string; kind: string; sourceKind: string; title: string; language?: string; transcript?: string; transcriptTranslation?: string; text?: string; textTranslation?: string; processing: string; synthetic?: boolean; claims: Array<{ term: string; label: string; quote: string; quoteTranslation?: string; page?: number | null; startSec?: number | null; endSec?: number | null; confidence: number; basis: string }> }>;
  findings: SessionData['findings'];
  revisions: SessionData['revisions'];
  replies: SessionData['replies'];
  assumptions: string[];
  outstandingQuestions: string[];
  history: SessionData['history'];
  aiUsage: { calls: number; estCostInr: number };
  disclaimer: string;
}

/** Full, readable export (download/print). Evidence quotes and references are included; media files are not embedded. */
export function buildExportDocument(session: SessionData): ExportDocument {
  const comparison = buildComparison(buildComparisonInput(session));
  const itemized = {} as ExportDocument['itemized'];
  for (const id of ['A', 'B'] as const) {
    itemized[id] = comparison.offers[id].scenarios.map((s) => ({
      scenario: s.key,
      label: s.label,
      rent: s.cost.rentPaise,
      fees: s.cost.feesPaise,
      deduction: s.cost.deductionPaise,
      net: s.cost.netPaise,
      upfront: s.cost.upfrontPaise,
      deposit: s.cost.depositPaise,
      depositReturn: s.cost.depositReturnPaise,
      missing: s.cost.missing.map((m) => `${m.term}: ${m.reason}`),
      notes: s.cost.notes,
      assumptions: s.cost.assumptions,
    }));
  }
  const calls = session.aiCalls.filter((c) => c.service !== 'document-ai' || c.latencyMs > 0);
  return {
    title: 'CHECKOUT comparison',
    generatedAt: new Date().toISOString(),
    appVersion: '1.0.0',
    engineVersion: ENGINE_VERSION,
    version: session.version,
    isSample: session.isSample,
    stay: {
      checkIn: session.stay.checkIn,
      checkOut: session.stay.checkOut,
      checkOutLabel: formatDateShort(session.stay.checkOut),
      duration: formatDuration(comparison.stayMath),
      city: session.stay.city,
    },
    offers: session.offers,
    decision: {
      status: comparison.status,
      summary: comparison.summary,
      pairs: comparison.pairs,
      decisive: comparison.decisive,
      noQuestionReason: comparison.noQuestionReason,
      dependableWinner: comparison.dependableWinner,
      marginRange: comparison.marginRange,
    },
    itemized,
    evidence: session.evidence.map((e) => ({
      id: e.id,
      offerId: e.offerId,
      kind: e.kind,
      sourceKind: e.sourceKind,
      title: e.title,
      language: e.language,
      transcript: e.transcript,
      transcriptTranslation: e.transcriptTranslation,
      text: e.text,
      textTranslation: e.textTranslation,
      processing: e.processing.mode === 'cached' ? `Saved extraction from live run (${e.processing.processedAt})` : `Live (${e.processing.processedAt})`,
      synthetic: e.synthetic,
      claims: session.claims
        .filter((c) => c.evidenceId === e.id)
        .map((c) => ({
          term: c.term,
          label: c.label,
          quote: c.quote,
          quoteTranslation: c.quoteTranslation,
          page: c.page,
          startSec: c.startSec,
          endSec: c.endSec,
          confidence: c.confidence,
          basis: c.basis,
        })),
    })),
    findings: session.findings,
    revisions: session.revisions,
    replies: session.replies,
    assumptions: collectAssumptions(session, comparison),
    outstandingQuestions: collectOutstandingQuestions(session, comparison),
    history: session.history,
    aiUsage: { calls: calls.length, estCostInr: Math.round(calls.reduce((a, c) => a + c.estCostInr, 0) * 100) / 100 },
    disclaimer: DISCLAIMER,
  };
}

export { deductionWhatIf, getComparison, computeStay };
