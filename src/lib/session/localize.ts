import { KEYS, getStore } from '@/lib/store';
import { numbersPreserved, translateText } from '@/lib/sarvam/translate';
import { claimLabelLocalized } from '@/lib/i18n/claim-labels';
import type { OperatorReply, SessionData, ComparisonResult } from '@/lib/engine/types';

export type LocalizableLang = 'te-IN' | 'hi-IN';

interface ViewLike {
  session: SessionData;
  comparison: ComparisonResult;
  replies: OperatorReply[];
  canGenerateQuestion: boolean;
  aiSummary: { calls: number; estCostInr: number; latencyMs: number };
}

interface Slot {
  obj: Record<string, unknown>;
  key: string;
  text: string;
}

function collectSlots(view: ViewLike, lang: LocalizableLang): Slot[] {
  const slots: Slot[] = [];
  const add = (obj: unknown, key: string | number) => {
    if (!obj || typeof obj !== 'object') return;
    const rec = obj as Record<string, unknown>;
    const t = rec[key as string];
    if (typeof t === 'string' && t.trim()) slots.push({ obj: rec, key: String(key), text: t });
  };

  const c = view.comparison;
  add(c, 'summary');
  add(c, 'noQuestionReason');
  if (c.decisive) {
    add(c.decisive, 'explanation');
    for (const o of c.decisive.candidateOutcomes ?? []) add(o, 'label');
  }
  for (const p of c.pairs) {
    add(p, 'label');
    add(p, 'reason');
  }
  for (const id of ['A', 'B'] as const) {
    const o = c.offers[id];
    for (const w of o.warnings) add(o.warnings, o.warnings.indexOf(w));
    for (const s of o.scenarios) {
      add(s, 'label');
      s.cost.notes.forEach((_, i) => add(s.cost.notes, i));
      s.cost.assumptions.forEach((_, i) => add(s.cost.assumptions, i));
      for (const m of s.cost.missing) add(m, 'reason');
      for (const t of Object.keys(s.basisByTerm) as (keyof typeof s.basisByTerm)[]) add(s.basisByTerm[t], 'label');
    }
  }

  for (const f of view.session.findings) add(f, 'explanation');
  for (const cl of view.session.claims) {
    // Structured claim labels are generated from the data (numbers never go through translation).
    const local = claimLabelLocalized(cl, lang);
    if (local) cl.label = local;
    else add(cl, 'label');
  }
  for (const r of view.session.revisions) {
    add(r, 'summary');
    add(r, 'title');
  }
  for (const rep of view.session.replies) add(rep, 'kindExplanation');
  for (const h of view.session.history) {
    add(h, 'summary');
    add(h, 'detail');
  }
  for (const ev of view.session.evidence) {
    if (ev.processing) add(ev.processing, 'note');
    if (ev.qualityNote) add(ev, 'qualityNote');
  }
  return slots;
}

/**
 * Translates display strings with Mayura, cached per language in the store.
 * Batches lines in one call when Mayura preserves line structure; falls back to
 * per-line calls. Any translation that changes a number is rejected (English kept).
 */
export async function translateMany(texts: string[], lang: LocalizableLang): Promise<Map<string, string>> {
  const store = getStore();
  const cacheKey = `cache/i18n/${lang}.json`;
  let cache: Record<string, string> = {};
  try {
    cache = (await store.getJSON<Record<string, string>>(cacheKey)) ?? {};
  } catch {
    cache = {};
  }
  const unique = [...new Set(texts)];
  const missing = unique.filter((t) => !(t in cache));
  let changed = false;

  if (missing.length > 0) {
    // Translate one string per call. Mayura does not reliably preserve line counts when several
    // strings are joined with newlines (observed: merged/split lines), so batching mis-maps labels.
    const clean = (s: string) => s.replace(/\s*\n\s*/g, ' ').trim();
    const CONCURRENCY = 6;
    for (let i = 0; i < missing.length; i += CONCURRENCY) {
      const chunk = missing.slice(i, i + CONCURRENCY);
      const outs = await Promise.all(
        chunk.map(async (original) => {
          try {
            const res = await translateText({ input: clean(original), source: 'en-IN', target: lang, mode: 'formal' });
            const tr = res.translatedText.trim();
            // Keep the English original if the translation lost or altered a number, but cache the decision.
            return [original, tr && numbersPreserved(original, tr) ? tr : original, true] as const;
          } catch {
            // Transient provider failure: keep English and do not cache, so a later request retries.
            return [original, original, !/[A-Za-z]/.test(original)] as const;
          }
        }),
      );
      for (const [original, tr, cacheable] of outs) {
        if (cacheable) {
          cache[original] = tr;
          changed = true;
        }
      }
    }
    if (changed) {
      try {
        await store.putJSON(cacheKey, cache);
      } catch {
        // Cache write failures are non-fatal.
      }
    }
  }

  return new Map(unique.map((t) => [t, cache[t] ?? t]));
}

/**
 * Returns a copy of the session view with dynamic display strings (verdict summary,
 * scenario labels, findings, claim labels, history, reply explanations) translated.
 * Quotes, transcripts and original-language content are never touched.
 */
export async function localizeView<T extends ViewLike>(view: T, lang: LocalizableLang): Promise<T> {
  const clone = JSON.parse(JSON.stringify(view)) as T;
  const slots = collectSlots(clone, lang);
  if (slots.length === 0) return clone;
  const map = await translateMany(
    slots.map((s) => s.text),
    lang,
  );
  for (const s of slots) {
    const tr = map.get(s.text);
    if (tr) s.obj[s.key] = tr;
  }
  return clone;
}

export { KEYS };
