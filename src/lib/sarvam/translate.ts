import { estTranslateCostInr, sarvamRequest, type Tracker } from './client';

export type IndicLanguageCode = 'te-IN' | 'hi-IN' | 'en-IN';

export interface TranslationResult {
  translatedText: string;
  sourceLanguageCode: string;
  chars: number;
}

/** Splits text into chunks under Mayura's 1000-char limit, preferring sentence boundaries. */
export function chunkText(text: string, max = 900): string[] {
  const clean = text.trim();
  if (clean.length <= max) return clean ? [clean] : [];
  const sentences = clean.match(/[^.!?।\n]+[.!?।\n]*/g) ?? [clean];
  const chunks: string[] = [];
  let current = '';
  for (const s of sentences) {
    if ((current + s).length > max) {
      if (current) chunks.push(current.trim());
      if (s.length > max) {
        // Hard split long sentence.
        for (let i = 0; i < s.length; i += max) chunks.push(s.slice(i, i + max).trim());
        current = '';
      } else {
        current = s;
      }
    } else {
      current += s;
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks;
}

/** Mayura v1 translation. Preserves amounts/dates by construction; callers verify them. */
export async function translateText(opts: {
  input: string;
  source: IndicLanguageCode | 'auto';
  target: IndicLanguageCode;
  mode?: 'formal' | 'modern-colloquial';
  tracker?: Tracker;
}): Promise<TranslationResult> {
  if (opts.source !== 'auto' && opts.source === opts.target) {
    return { translatedText: opts.input, sourceLanguageCode: opts.source, chars: 0 };
  }
  const chunks = chunkText(opts.input);
  if (chunks.length === 0) return { translatedText: '', sourceLanguageCode: opts.source === 'auto' ? opts.target : opts.source, chars: 0 };
  let out = '';
  let detected = opts.source === 'auto' ? opts.target : opts.source;
  for (const chunk of chunks) {
    const json = await sarvamRequest<{ translated_text?: string; source_language_code?: string }>('/translate', {
      service: 'mayura',
      model: 'mayura:v1',
      tracker: opts.tracker,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        input: chunk,
        source_language_code: opts.source,
        target_language_code: opts.target,
        model: 'mayura:v1',
        mode: opts.mode ?? 'formal',
        numerals_format: 'international',
      }),
      timeoutMs: 45_000,
      estCost: () => estTranslateCostInr(chunk.length),
      usageOf: () => ({ chars: chunk.length, source: opts.source, target: opts.target }),
    });
    if (!json.translated_text) throw new Error('Sarvam translation returned no text');
    if (json.source_language_code) detected = json.source_language_code as IndicLanguageCode;
    out += (out ? ' ' : '') + json.translated_text.trim();
  }
  return { translatedText: out, sourceLanguageCode: detected, chars: opts.input.length };
}

/** Language identification for pasted text (max 1000 chars). Returns e.g. 'en-IN', 'te-IN'. */
export async function identifyLanguage(input: string, tracker?: Tracker): Promise<{ languageCode: string | null; scriptCode: string | null }> {
  const text = input.slice(0, 1000);
  if (!text.trim()) return { languageCode: null, scriptCode: null };
  try {
    const json = await sarvamRequest<{ language_code?: string | null; script_code?: string | null }>('/text-lid', {
      service: 'text-lid',
      model: 'text-lid',
      tracker,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ input: text }),
      timeoutMs: 20_000,
      estCost: () => (text.length * 0.35) / 1000,
      usageOf: () => ({ chars: text.length }),
    });
    return { languageCode: json.language_code ?? null, scriptCode: json.script_code ?? null };
  } catch {
    return { languageCode: null, scriptCode: null };
  }
}

/** True when every number/amount token in the source also appears in the translation. */
export function numbersPreserved(source: string, translated: string): boolean {
  const nums = (s: string) => (s.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((n) => n.replace(/,/g, ''));
  const a = new Set(nums(source));
  const b = new Set(nums(translated));
  for (const n of a) if (!b.has(n)) return false;
  return true;
}
