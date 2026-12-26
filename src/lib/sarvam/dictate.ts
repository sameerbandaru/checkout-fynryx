import { sarvamRequest, type Tracker } from './client';

export interface DictateResult {
  transcript: string;
  /** Finished text: punctuation, fillers removed, numbers as digits. */
  text: string;
  languageCode: string | null;
  /** Optional structured output requested through output_rules (JSON string). */
  outputText: string | null;
  degraded: string | null;
  durationSec: number;
  requestId?: string;
}

const DICTATE_INR_PER_MINUTE = 0.5;

/**
 * Sarvam Dictate (clip endpoint, up to 30 seconds): speech → finished text, optionally with a
 * structured `output` produced from the whole recording via `output_rules`.
 */
export async function dictateAudio(opts: {
  buffer: Buffer;
  filename: string;
  mime: string;
  languageCode?: string;
  mode?: 'codemix' | 'transcribe' | 'verbatim';
  stylePreset?: 'clean' | 'light' | 'none';
  contextText?: string;
  outputRules?: string;
  tracker?: Tracker;
  timeoutMs?: number;
}): Promise<DictateResult> {
  const fd = new FormData();
  fd.append('file', new Blob([new Uint8Array(opts.buffer)], { type: opts.mime || 'audio/wav' }), opts.filename || 'clip.wav');
  fd.append('language_code', opts.languageCode ?? 'auto');
  fd.append('mode', opts.mode ?? 'codemix');
  fd.append('style', JSON.stringify({ preset: opts.stylePreset ?? 'clean' }));
  if (opts.contextText) fd.append('context', JSON.stringify({ text: opts.contextText.slice(0, 2000) }));
  if (opts.outputRules) fd.append('output_rules', JSON.stringify(opts.outputRules.slice(0, 4000)));

  const json = await sarvamRequest<{
    request_id?: string;
    transcript?: string;
    text?: string;
    language_code?: string | null;
    degraded?: string | null;
    output?: { text?: string | null; degraded?: string | null } | null;
    usage?: { audio_duration_s?: number };
  }>('/v2/dictate', {
    service: 'dictate',
    model: 'dictate-v1',
    tracker: opts.tracker,
    body: fd,
    timeoutMs: opts.timeoutMs ?? 60_000,
    estCost: (parsed) => {
      const secs = (parsed as { usage?: { audio_duration_s?: number } })?.usage?.audio_duration_s ?? 0;
      return (secs / 60) * DICTATE_INR_PER_MINUTE;
    },
    usageOf: (parsed) => {
      const u = (parsed as { usage?: { audio_duration_s?: number; words?: number } })?.usage;
      return u ? { audio_seconds: u.audio_duration_s ?? 0, words: u.words ?? 0 } : undefined;
    },
  });

  return {
    transcript: json.transcript ?? '',
    text: json.text ?? json.transcript ?? '',
    languageCode: json.language_code ?? null,
    outputText: json.output?.text ?? null,
    degraded: json.degraded ?? null,
    durationSec: json.usage?.audio_duration_s ?? 0,
    requestId: json.request_id,
  };
}
