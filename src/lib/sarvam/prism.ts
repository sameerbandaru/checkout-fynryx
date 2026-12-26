import { estPrismCostInr, sarvamRequest, type Tracker } from './client';

export interface PrismChoiceResult {
  choice: string;
  probabilities: Record<string, number>;
  confidence: number;
}

export interface ClefQuestion {
  type: 'choice' | 'noul' | 'score';
  instructions?: string;
  criteria?: Record<string, string> | string[] | { true?: string; false?: string };
}

export interface ClefAnswer {
  type: string;
  choice?: string;
  confidence?: number;
  probabilities?: Record<string, number>;
  noul?: number;
  score?: number;
}

const CLEF_INR_PER_MILLION_INPUT = 20;

/**
 * Clef — the image-capable decision model on the SystemOne endpoint. Returns calibrated
 * probabilities for typed questions about an image (base64, raw or data URI).
 */
export async function clefDecide(opts: {
  state: string;
  images: string[];
  questions: Record<string, ClefQuestion>;
  tracker?: Tracker;
}): Promise<{ answers: Record<string, ClefAnswer>; inputTokens: number }> {
  const json = await sarvamRequest<{
    answers?: Record<string, ClefAnswer>;
    usage?: { input_tokens?: number };
  }>('/v2/systemone', {
    service: 'clef',
    model: 'clef',
    tracker: opts.tracker,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'clef', state: opts.state, images: opts.images, questions: opts.questions }),
    timeoutMs: 60_000,
    estCost: (parsed) => ((parsed as { usage?: { input_tokens?: number } })?.usage?.input_tokens ?? 0) * CLEF_INR_PER_MILLION_INPUT / 1_000_000,
    usageOf: (parsed) => {
      const u = (parsed as { usage?: { input_tokens?: number } })?.usage;
      return u ? { input_tokens: u.input_tokens ?? 0 } : undefined;
    },
  });
  return { answers: json.answers ?? {}, inputTokens: json.usage?.input_tokens ?? 0 };
}

/**
 * Sarvam Prism (SystemOne decision API): one calibrated `choice` question over a state.
 * A probability is a signal, never proof — callers must not treat it as truth.
 */
export async function prismChoice(opts: {
  state: string | Record<string, unknown>;
  instructions: string;
  criteria: Record<string, string>;
  tracker?: Tracker;
}): Promise<PrismChoiceResult> {
  const json = await sarvamRequest<{
    answers?: Record<string, { type?: string; choice?: string; confidence?: number; probabilities?: Record<string, number> }>;
  }>('/v2/systemone', {
    service: 'sarvam-prism',
    model: 'sarvam-prism',
    tracker: opts.tracker,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'sarvam-prism',
      state: opts.state,
      questions: {
        q: { type: 'choice', instructions: opts.instructions, criteria: opts.criteria },
      },
    }),
    timeoutMs: 45_000,
    estCost: (parsed) => estPrismCostInr((parsed as { usage?: { input_tokens?: number } })?.usage),
    usageOf: (parsed) => {
      const u = (parsed as { usage?: { input_tokens?: number } })?.usage;
      return u ? { input_tokens: u.input_tokens ?? 0 } : undefined;
    },
  });
  const ans = json.answers?.q;
  if (!ans || typeof ans.choice !== 'string' || !ans.probabilities) {
    throw new Error('Sarvam Prism returned no choice answer');
  }
  return {
    choice: ans.choice,
    probabilities: ans.probabilities,
    confidence: typeof ans.confidence === 'number' ? ans.confidence : 0,
  };
}

/** A yes/no (noul) probability question on Prism. Returns probability that the answer is yes. */
export async function prismYesNo(opts: {
  state: string | Record<string, unknown>;
  instructions: string;
  tracker?: Tracker;
}): Promise<number> {
  const json = await sarvamRequest<{ answers?: Record<string, { type?: string; noul?: number }> }>('/v2/systemone', {
    service: 'sarvam-prism',
    model: 'sarvam-prism',
    tracker: opts.tracker,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'sarvam-prism',
      state: opts.state,
      questions: { q: { type: 'noul', instructions: opts.instructions } },
    }),
    timeoutMs: 45_000,
    estCost: (parsed) => estPrismCostInr((parsed as { usage?: { input_tokens?: number } })?.usage),
    usageOf: (parsed) => {
      const u = (parsed as { usage?: { input_tokens?: number } })?.usage;
      return u ? { input_tokens: u.input_tokens ?? 0 } : undefined;
    },
  });
  const v = json.answers?.q?.noul;
  if (typeof v !== 'number') throw new Error('Sarvam Prism returned no probability');
  return v;
}
