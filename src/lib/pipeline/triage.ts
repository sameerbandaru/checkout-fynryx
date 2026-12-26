import { clefDecide } from '@/lib/sarvam/prism';
import type { Tracker } from '@/lib/sarvam/client';

export interface TriageResult {
  model: 'clef';
  docKind: 'original_agreement' | 'revised_offer' | 'listing' | 'other' | string;
  docKindProb: number;
  probabilities: Record<string, number>;
  /** Probability that the image is clear enough to read reliably (null if Clef did not answer). */
  legibleProb: number | null;
  at: string;
}

export function isTriageableImage(mime: string): boolean {
  return /^image\/(png|jpe?g|webp)$/i.test(mime || '');
}

/**
 * Clef (SystemOne decision model, image-capable) triage for uploaded document images:
 *  - what kind of document is this (original agreement / revised offer / listing / other)?
 *  - is the image legible enough to read every amount and clause?
 * Returns null when the input is not an image or the model is unavailable (never fatal).
 */
export async function triageDocumentImage(opts: { buffer: Buffer; mime: string; tracker?: Tracker }): Promise<TriageResult | null> {
  if (!isTriageableImage(opts.mime)) return null;
  try {
    const { answers } = await clefDecide({
      state: 'A document photographed or scanned by a student comparing two paying-guest (PG) accommodation offers in India.',
      images: [opts.buffer.toString('base64')],
      questions: {
        doc_kind: {
          type: 'choice',
          instructions: 'What kind of document is this?',
          criteria: {
            original_agreement:
              'A rental or PG agreement, licence or terms document with numbered clauses (rent, deposit, lock-in, notice).',
            revised_offer:
              'A revised, amended or updated offer or letter that replaces or changes a clause for specific stay dates or a specific stay.',
            listing: 'An advertisement, listing, brochure or chat message — not a signed agreement or letter.',
            other: 'Anything else: receipt, ID, blank page or unrelated document.',
          },
        },
        legible: {
          type: 'noul',
          instructions: 'Is the image clear enough that every amount and clause on it can be read reliably?',
          criteria: { true: 'Sharp, well lit, all text readable.', false: 'Blurred, dark, glared, cut off or otherwise hard to read.' },
        },
      },
      tracker: opts.tracker,
    });
    const kind = answers.doc_kind;
    if (!kind || typeof kind.choice !== 'string' || !kind.probabilities) return null;
    const leg = answers.legible;
    return {
      model: 'clef',
      docKind: kind.choice,
      docKindProb: kind.probabilities[kind.choice] ?? 0,
      probabilities: kind.probabilities,
      legibleProb: typeof leg?.noul === 'number' ? leg.noul : null,
      at: new Date().toISOString(),
    };
  } catch {
    return null;
  }
}
