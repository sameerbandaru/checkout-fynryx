import type { Paise } from './money';
import type { StayMath } from './dates';

export type OfferId = 'A' | 'B';

export const TERM_KEYS = [
  'rent',
  'deposit',
  'early_exit_deduction',
  'minimum_stay',
  'notice_period',
  'other_fees',
] as const;
export type TermKey = (typeof TERM_KEYS)[number];

export type ClaimBasis = 'written' | 'listing' | 'promise' | 'message' | 'revision' | 'user';
export type SourceKind = 'listing' | 'voice' | 'document' | 'operator_reply' | 'revised_offer' | 'user';

/** How the deposit behaves when the tenant leaves. All rules are evaluated on completed billing months. */
export type DeductionRule =
  | { kind: 'none' }
  | { kind: 'full_deposit_before_months'; months: number }
  | { kind: 'fixed_before_months'; months: number; amountPaise: Paise }
  | { kind: 'unknown_before_months'; months: number }
  | { kind: 'unknown' };

export interface FeeItem {
  label: string;
  amountPaise: Paise;
  cadence: 'one_time' | 'monthly';
  /** A fee that is part of the rent is never added again. */
  includedInRent: boolean;
}

export interface FeesValue {
  items: FeeItem[];
  /** True only when a source explicitly says there are no other charges. */
  noOtherFees: boolean;
}

export type ClaimValue =
  | { kind: 'money'; amountPaise: Paise }
  | { kind: 'deposit'; amountPaise: Paise; describedRefundable: boolean | null }
  | { kind: 'deduction_rule'; rule: DeductionRule }
  | { kind: 'months'; months: number }
  | { kind: 'days'; days: number }
  | { kind: 'fees'; fees: FeesValue }
  | { kind: 'text'; text: string };

/** Limits a revised offer to the stay or duration it actually covers. */
export interface ClaimScope {
  checkIn?: string;
  checkOut?: string;
  minMonths?: number;
  maxMonths?: number;
  note?: string;
}

export interface EvidenceRef {
  evidenceId: string | null;
  sourceKind: SourceKind;
  quote: string;
  quoteTranslation?: string;
  language?: string;
  startSec?: number | null;
  endSec?: number | null;
  page?: number | null;
  bbox?: [number, number, number, number] | null;
  confidence: number;
  lowConfidence?: boolean;
}

export interface Claim {
  id: string;
  offerId: OfferId;
  term: TermKey;
  basis: ClaimBasis;
  value: ClaimValue;
  /** Plain-language summary, e.g. "₹10,000 deposit forfeited if you leave before 6 months". */
  label: string;
  quote: string;
  quoteTranslation?: string;
  language?: string;
  sourceKind: SourceKind;
  evidenceId: string | null;
  startSec?: number | null;
  endSec?: number | null;
  page?: number | null;
  bbox?: [number, number, number, number] | null;
  confidence: number;
  lowConfidence?: boolean;
  speaker?: 'operator' | 'student' | 'unknown';
  scope?: ClaimScope | null;
  revisionId?: string | null;
  createdAt: string;
  /** False once corrected/superseded by the student. */
  active: boolean;
  supersedes?: string | null;
  extractedBy?: string;
}

export interface Revision {
  id: string;
  offerId: OfferId;
  evidenceId: string | null;
  title: string;
  summary: string;
  scope: ClaimScope;
  termsReplaced?: TermKey[];
  claimIds: string[];
  createdAt: string;
  sourceKind: 'revised_offer' | 'operator_reply';
  rawText?: string;
}

export type EvidenceKind = 'voice' | 'document' | 'text';

export interface TranscriptWord {
  text: string;
  start: number | null;
  end: number | null;
}

export interface EvidenceItem {
  id: string;
  offerId: OfferId;
  kind: EvidenceKind;
  sourceKind: SourceKind;
  title: string;
  filename?: string;
  mime?: string;
  sizeBytes?: number;
  language?: string;
  durationSec?: number | null;
  /** Voice: original transcript + word timestamps + translation. */
  transcript?: string;
  transcriptTranslation?: string;
  words?: TranscriptWord[];
  /** Text / listing / reply content. */
  text?: string;
  textTranslation?: string;
  /** Document page count and rendered page image keys. */
  pageCount?: number;
  /** Set when the browser's sharpness check flagged the photo as blurry. */
  qualityNote?: string;
  /** Image triage from Clef (document kind + legibility), when available. */
  triage?: {
    model: string;
    docKind: string;
    docKindProb: number;
    probabilities: Record<string, number>;
    legibleProb: number | null;
    at: string;
  };
  /** Processing provenance, shown honestly in the UI. */
  processing: {
    mode: 'live' | 'cached';
    model?: string;
    processedAt: string;
    cachedFrom?: string;
    note?: string;
    failure?: string;
  };
  createdAt: string;
  synthetic?: boolean;
}

export interface Resolution {
  term: TermKey;
  claimId: string;
  by: 'student';
  at: string;
  note?: string;
}

export interface AnalysisFinding {
  id: string;
  offerId: OfferId;
  term: TermKey;
  status: 'agree' | 'conflict' | 'incomplete' | 'conditional' | 'different_scope';
  explanation: string;
  claimIds: string[];
  prism?: {
    model: string;
    choice: string;
    probabilities: Record<string, number>;
    confidence: number;
  } | null;
  source: 'sarvam-105b' | 'rules' | 'sarvam-105b+sarvam-prism';
  createdAt: string;
}

export interface AiCallRecord {
  id: string;
  service: 'saaras' | 'document-ai' | 'sarvam-105b' | 'sarvam-prism' | 'clef' | 'dictate' | 'mayura' | 'bulbul' | 'text-lid';
  model: string;
  at: string;
  latencyMs: number;
  status: 'ok' | 'error';
  usage?: Record<string, number | string>;
  estCostInr: number;
  requestId?: string;
  error?: string;
}

export interface HistoryEntry {
  id: string;
  at: string;
  type:
    | 'session_created'
    | 'evidence_added'
    | 'evidence_removed'
    | 'claim_corrected'
    | 'revision_received'
    | 'revision_selected'
    | 'revision_unselected'
    | 'question_generated'
    | 'question_sent'
    | 'reply_received'
    | 'stay_changed'
    | 'offer_renamed'
    | 'assumption_set';
  summary: string;
  detail?: string;
  version: number;
}

export interface OfferProfile {
  id: OfferId;
  name: string;
  location?: string;
  synthetic?: boolean;
}

export interface OperatorReply {
  id: string;
  requestId: string;
  offerId: OfferId;
  receivedAt: string;
  channel: 'operator_link' | 'manual';
  kind: 'vague' | 'specific_claim' | 'revised_offer' | 'refusal' | 'other';
  kindExplanation: string;
  prism?: { choice: string; probabilities: Record<string, number>; confidence: number } | null;
  text: string;
  textTranslation?: string;
  language?: string;
  /** Parsed deduction amount, when the reply states one. */
  deductionAmountPaise?: Paise | null;
  /** Set when the reply arrived as a written document/revision. */
  revisionId?: string | null;
  evidenceId?: string | null;
  /** The stay the question was asked about. */
  askedForStay: { checkIn: string; checkOut: string };
  stale: boolean;
  applied?: boolean;
  idempotencyKey?: string;
}

export interface OperatorRequest {
  id: string;
  token: string;
  offerId: OfferId;
  createdAt: string;
  expiresAt: string;
  status: 'open' | 'answered' | 'expired';
  questionEnglish: string;
  questionLocal: string;
  questionLanguage: string;
  askedForStay: { checkIn: string; checkOut: string };
  stayMonths: number;
  offerName: string;
  replyIds: string[];
  viewedAt?: string | null;
}

export interface SessionData {
  id: string;
  schemaVersion: 1;
  createdAt: string;
  updatedAt: string;
  version: number;
  isSample: boolean;
  sampleId?: string;
  stay: { checkIn: string; checkOut: string; city?: string };
  offers: Record<OfferId, OfferProfile>;
  evidence: EvidenceItem[];
  claims: Claim[];
  revisions: Revision[];
  resolutions: Partial<Record<OfferId, Partial<Record<TermKey, string>>>>;
  selectedRevision: Partial<Record<OfferId, string | null>>;
  findings: AnalysisFinding[];
  operatorRequests: OperatorRequest[];
  replies: OperatorReply[];
  history: HistoryEntry[];
  aiCalls: AiCallRecord[];
  /** Cached derived comparison for the current state (engine output). */
  engineVersion: string;
  /** Set when the sample was loaded from a saved real run because live providers were unavailable. */
  replay?: { savedAt: string; reason: string };
  deletion?: { requestedAt: string };
}

export interface ResolvedTermClaim {
  claimId: string;
  basis: ClaimBasis;
  label: string;
}

export interface ResolvedTerms {
  rent?: { claimId: string; amountPaise: Paise; basis: ClaimBasis; label: string };
  deposit?: { claimId: string; amountPaise: Paise; describedRefundable: boolean | null; basis: ClaimBasis; label: string };
  deductionRule?: { claimId: string; rule: DeductionRule; basis: ClaimBasis; label: string };
  minimumStay?: { claimId: string; months: number; basis: ClaimBasis; label: string };
  noticePeriod?: { claimId: string; days: number; basis: ClaimBasis; label: string };
  fees?: { claimId: string; fees: FeesValue; basis: ClaimBasis; label: string };
}

export interface CostMissing {
  term: TermKey;
  reason: string;
}

export interface CostResult {
  known: boolean;
  missing: CostMissing[];
  rentPaise: Paise | null;
  feesPaise: Paise | null;
  deductionPaise: Paise | null;
  netPaise: Paise | null;
  upfrontPaise: Paise | null;
  depositPaise: Paise | null;
  depositReturnPaise: Paise | null;
  assumptions: string[];
  notes: string[];
}

export interface ScenarioCandidate {
  claimId: string;
  basis: ClaimBasis;
  label: string;
  valueKey: string;
  value: ClaimValue;
}

export interface OfferScenario {
  key: string;
  label: string;
  /** Which claim was used for each term in this scenario. */
  basisByTerm: Partial<Record<TermKey, ResolvedTermClaim>>;
  resolved: ResolvedTerms;
  cost: CostResult;
}

export interface PairOutcome {
  key: string;
  label: string;
  aKey: string;
  bKey: string;
  aNetPaise: Paise | null;
  bNetPaise: Paise | null;
  winner: OfferId | 'tie' | null;
  marginPaise: Paise | null;
  reason?: string;
}

export type ComparisonStatus = 'winner' | 'tie' | 'unresolved' | 'cannot_compare';

export interface DecisiveCandidateOutcome {
  claimId: string | null;
  basis: ClaimBasis | 'entered';
  label: string;
  deductionPaise: Paise | null;
  offerNetPaise: Paise | null;
  winner: OfferId | 'tie' | null;
  marginPaise: Paise | null;
}

export interface DecisiveAnalysis {
  term: TermKey;
  offerId: OfferId;
  kind: 'deduction_threshold' | 'value_question';
  thresholdPaise: Paise;
  offerBasePaise: Paise;
  otherOfferNetPaise: Paise;
  otherOfferScenarioKey: string;
  candidateOutcomes: DecisiveCandidateOutcome[];
  flips: boolean;
  unknownCandidate: boolean;
  explanation: string;
}

export interface ComparisonResult {
  stay: { checkIn: string; checkOut: string };
  stayMath: StayMath;
  offers: Record<OfferId, { scenarios: OfferScenario[]; warnings: string[] }>;
  pairs: PairOutcome[];
  status: ComparisonStatus;
  winners: (OfferId | 'tie')[];
  dependableWinner?: OfferId;
  marginRange?: { minPaise: Paise; maxPaise: Paise };
  unresolvedTerms: { offerId: OfferId; term: TermKey }[];
  decisive: DecisiveAnalysis | null;
  noQuestionReason: string | null;
  summary: string;
}
