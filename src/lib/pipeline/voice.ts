import { transcribeAudio, wavDurationSec } from '@/lib/sarvam/speech';
import { numbersPreserved, translateText, type IndicLanguageCode } from '@/lib/sarvam/translate';
import type { Tracker } from '@/lib/sarvam/client';
import type { Claim, OfferId, TranscriptWord } from '@/lib/engine/types';
import { extractClaimsFromText } from './text';

export interface VoicePipelineResult {
  transcript: string;
  transcriptTranslation?: string;
  words: TranscriptWord[];
  language: string;
  durationSec: number | null;
  claims: Claim[];
  warnings: string[];
}

export async function runVoicePipeline(opts: {
  buffer: Buffer;
  filename: string;
  mime: string;
  offerId: OfferId;
  offerName: string;
  evidenceId: string;
  languageCode?: IndicLanguageCode;
  tracker?: Tracker;
}): Promise<VoicePipelineResult> {
  const warnings: string[] = [];
  const durationSec = wavDurationSec(opts.buffer);

  const stt = await transcribeAudio({
    buffer: opts.buffer,
    filename: opts.filename,
    mime: opts.mime,
    languageCode: opts.languageCode ?? 'te-IN',
    mode: 'codemix',
    tracker: opts.tracker,
    durationSec: durationSec ?? 30,
  });

  const language = stt.languageCode || opts.languageCode || 'te-IN';
  let transcriptTranslation: string | undefined;
  if (language !== 'en-IN') {
    try {
      const tr = await translateText({
        input: stt.transcript,
        source: language as IndicLanguageCode,
        target: 'en-IN',
        tracker: opts.tracker,
      });
      transcriptTranslation = tr.translatedText;
      if (!numbersPreserved(stt.transcript, transcriptTranslation)) {
        warnings.push('The English translation changed a number. The original transcript is kept alongside; check it before relying on a figure.');
      }
    } catch {
      warnings.push('Translation to English was unavailable. The original transcript is still shown.');
    }
  }

  const extraction = await extractClaimsFromText({
    offerId: opts.offerId,
    offerName: opts.offerName,
    evidenceId: opts.evidenceId,
    sourceKind: 'voice',
    originalText: stt.transcript,
    translation: transcriptTranslation,
    language,
    words: stt.words,
    speaker: 'operator',
    tracker: opts.tracker,
  });

  // If a claim quote has no timestamp, fall back to the whole recording range (honest, lower precision).
  const endFallback = durationSec ?? Math.max(0, ...stt.words.map((w) => w.end ?? 0));
  const claims = extraction.claims.map((c) => {
    if (c.startSec === null || c.endSec === null) {
      return { ...c, startSec: 0, endSec: endFallback, lowConfidence: true };
    }
    return c;
  });

  return {
    transcript: stt.transcript,
    transcriptTranslation,
    words: stt.words,
    language,
    durationSec: durationSec ?? (endFallback || null),
    claims,
    warnings: [...warnings, ...extraction.warnings],
  };
}
