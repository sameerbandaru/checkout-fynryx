import type { Claim, ComparisonResult, OfferId, OperatorReply } from '@/lib/engine/types';
import type { SessionViewData } from './types';

export interface ReportClaimRef {
  id: string;
  offerId: OfferId;
  evidenceId?: string | null;
  term: string;
  basis: string;
  label: string;
  quote: string;
  quoteTranslation?: string;
  language?: string;
  sourceKind: string;
  confidence: number;
  page?: number | null;
  startSec?: number | null;
  endSec?: number | null;
  scope?: Claim['scope'];
  active?: boolean;
}

export interface ReportModel {
  mode: 'export' | 'share';
  generatedAt: string;
  version: number;
  engineVersion: string;
  isSample: boolean;
  stay: { checkIn: string; checkOut: string; duration: string; city?: string };
  offers: Record<OfferId, { name: string; location?: string }>;
  comparison: ComparisonResult;
  findings: SessionViewData['session']['findings'];
  claims: ReportClaimRef[];
  revisions: Array<{ id: string; offerId: OfferId; title: string; summary: string; scope: Claim['scope']; selected: boolean; createdAt: string }>;
  evidence: Array<{ id: string; offerId: OfferId; kind: string; sourceKind: string; title: string; language?: string; synthetic?: boolean; processing: string; transcript?: string; transcriptTranslation?: string; text?: string }>;
  replies: OperatorReply[];
  assumptions: string[];
  outstandingQuestions: string[];
  history: Array<{ at: string; type: string; summary: string; version: number }>;
  aiSummary: { calls: number; estCostInr: number };
  disclaimer: string;
}

const DISCLAIMER =
  'CHECKOUT compares the terms you provide. It is not legal advice and cannot establish whether a clause is legally enforceable or guarantee that a deposit will be refunded. Figures are projections based on the stated terms and assumptions.';

function collectAssumptions(view: SessionViewData): string[] {
  const out = new Set<string>();
  for (const id of ['A', 'B'] as const) {
    for (const s of view.comparison.offers[id].scenarios) {
      for (const a of s.cost.assumptions) out.add(`${view.session.offers[id].name}: ${a}`);
    }
  }
  const notice = view.session.claims.find((c) => c.term === 'notice_period' && c.active);
  if (notice) out.add(`Notice period is assumed to be served (${notice.label}). No source attaches a fee to notice in this comparison.`);
  if (view.session.isSample) out.add('Sample data: all people, properties and documents are fictional and synthetic.');
  return [...out];
}

function collectOutstanding(view: SessionViewData): string[] {
  const out: string[] = [];
  const c = view.comparison;
  if (c.decisive) {
    out.push(
      `${view.session.offers[c.decisive.offerId].name}: how much of the deposit will be deducted in total for this stay? (Break-even: ₹${new Intl.NumberFormat('en-IN').format(c.decisive.thresholdPaise / 100)}.)`,
    );
  }
  for (const id of ['A', 'B'] as const) {
    for (const s of c.offers[id].scenarios) {
      for (const m of s.cost.missing) {
        const line = `${view.session.offers[id].name}: ${m.reason}`;
        if (!out.includes(line)) out.push(line);
      }
    }
  }
  if (out.length === 0) out.push('No outstanding questions for this stay — every stated term is consistent.');
  return out;
}

export function reportFromView(view: SessionViewData): ReportModel {
  const { session, comparison, replies } = view;
  return {
    mode: 'export',
    generatedAt: new Date().toISOString(),
    version: session.version,
    engineVersion: session.engineVersion,
    isSample: session.isSample,
    stay: {
      checkIn: comparison.stay.checkIn,
      checkOut: comparison.stay.checkOut,
      duration: formatDurationLocal(comparison),
      city: session.stay.city,
    },
    offers: {
      A: { name: session.offers.A.name, location: session.offers.A.location },
      B: { name: session.offers.B.name, location: session.offers.B.location },
    },
    comparison,
    findings: session.findings,
    claims: session.claims.filter((c) => c.active).map((c) => ({
      id: c.id,
      offerId: c.offerId,
      evidenceId: c.evidenceId,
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
      scope: c.scope,
    })),
    revisions: session.revisions.map((r) => ({
      id: r.id,
      offerId: r.offerId,
      title: r.title,
      summary: r.summary,
      scope: r.scope,
      selected: session.selectedRevision[r.offerId] === r.id,
      createdAt: r.createdAt,
    })),
    evidence: session.evidence.map((e) => ({
      id: e.id,
      offerId: e.offerId,
      kind: e.kind,
      sourceKind: e.sourceKind,
      title: e.title,
      language: e.language,
      synthetic: e.synthetic,
      processing:
        e.processing.mode === 'cached'
          ? `Saved extraction from a live run on ${e.processing.processedAt.slice(0, 10)}`
          : `Processed live on ${e.processing.processedAt.slice(0, 10)}`,
      transcript: e.transcript,
      transcriptTranslation: e.transcriptTranslation,
      text: e.text,
    })),
    replies,
    assumptions: collectAssumptions(view),
    outstandingQuestions: collectOutstanding(view),
    history: session.history,
    aiSummary: { calls: view.aiSummary.calls, estCostInr: view.aiSummary.estCostInr },
    disclaimer: DISCLAIMER,
  };
}

function formatDurationLocal(c: ComparisonResult): string {
  const m = c.stayMath.wholeMonths;
  const d = c.stayMath.extraDays;
  const parts: string[] = [];
  if (m > 0) parts.push(`${m} month${m === 1 ? '' : 's'}`);
  if (d > 0) parts.push(`${d} day${d === 1 ? '' : 's'}`);
  return parts.join(' ') || '0 days';
}

/** Snapshot shape returned by /api/share/[token] (mirrors the server ShareSnapshot). */
export interface ShareSnapshotData {
  token: string;
  createdAt: string;
  version: number;
  engineVersion: string;
  isSample: boolean;
  stay: { checkIn: string; checkOut: string; duration: string; city?: string };
  offers: Record<OfferId, { name: string; location?: string }>;
  comparison: ComparisonResult;
  findings: SessionViewData['session']['findings'];
  claims: ReportClaimRef[];
  revisions: Array<{ id: string; offerId: OfferId; title: string; summary: string; scope: Claim['scope']; selected: boolean; createdAt: string }>;
  history: Array<{ at: string; type: string; summary: string; version: number }>;
  assumptions: string[];
  outstandingQuestions: string[];
  disclaimer: string;
  aiSummary: { calls: number; estCostInr: number };
}

export function reportFromSnapshot(snap: ShareSnapshotData): ReportModel {
  return {
    mode: 'share',
    generatedAt: snap.createdAt,
    version: snap.version,
    engineVersion: snap.engineVersion,
    isSample: snap.isSample,
    stay: snap.stay,
    offers: snap.offers,
    comparison: snap.comparison,
    findings: snap.findings,
    claims: snap.claims,
    revisions: snap.revisions,
    evidence: [],
    replies: [],
    assumptions: snap.assumptions,
    outstandingQuestions: snap.outstandingQuestions,
    history: snap.history,
    aiSummary: snap.aiSummary,
    disclaimer: snap.disclaimer,
  };
}
