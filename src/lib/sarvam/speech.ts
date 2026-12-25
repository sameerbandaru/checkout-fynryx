import { estSttCostInr, estTtsCostInr, sarvamRequest, type Tracker } from './client';
import type { TranscriptWord } from '@/lib/engine/types';

export interface TranscriptionResult {
  transcript: string;
  words: TranscriptWord[];
  languageCode: string;
  requestId?: string;
}

/**
 * Saaras v4 speech-to-text with word-level timestamps.
 * mode: 'codemix' keeps Telugu/Hindi-English code-mixed speech in the words spoken;
 * 'verbatim' preserves disfluencies and self-corrections.
 */
export async function transcribeAudio(opts: {
  buffer: Buffer;
  filename: string;
  mime: string;
  languageCode?: string;
  mode?: 'codemix' | 'verbatim' | 'transcribe';
  tracker?: Tracker;
  durationSec?: number;
}): Promise<TranscriptionResult> {
  const fd = new FormData();
  fd.append('file', new Blob([new Uint8Array(opts.buffer)], { type: opts.mime || 'audio/wav' }), opts.filename || 'audio.wav');
  fd.append('model', 'saaras:v4');
  fd.append('mode', opts.mode ?? 'codemix');
  fd.append('language_code', opts.languageCode ?? 'te-IN');
  fd.append('timestamp_granularity', 'word');

  const json = await sarvamRequest<{
    request_id?: string;
    transcript?: string;
    words?: { text: string; start: number | null; end: number | null }[];
    language_code?: string;
  }>('/speech-to-text', {
    service: 'saaras',
    model: 'saaras:v4',
    tracker: opts.tracker,
    body: fd,
    timeoutMs: 90_000,
    estCost: () => estSttCostInr(opts.durationSec ?? 30),
    usageOf: (p) => {
      const words = (p as { words?: unknown[] }).words;
      return { mode: opts.mode ?? 'codemix', words: words?.length ?? 0, audio_seconds: opts.durationSec ?? 0 };
    },
  });

  const words: TranscriptWord[] = (json.words ?? []).map((w) => ({
    text: w.text,
    start: typeof w.start === 'number' ? w.start : null,
    end: typeof w.end === 'number' ? w.end : null,
  }));

  return {
    transcript: json.transcript ?? words.map((w) => w.text).join(' '),
    words,
    languageCode: json.language_code ?? opts.languageCode ?? 'te-IN',
    requestId: json.request_id,
  };
}

export type TtsLanguage = 'te-IN' | 'hi-IN' | 'en-IN';

const SPEAKERS: Record<TtsLanguage, { female: string; male: string }> = {
  'te-IN': { female: 'kavitha_te_conversation', male: 'tarun_te_narration' },
  'hi-IN': { female: 'ishita_hi_ads', male: 'aditya_hi_conversational' },
  'en-IN': { female: 'ishita_en_customer', male: 'shubh_en_narration' },
};

/** Bulbul v4 Flash text-to-speech. Returns WAV bytes. */
export async function synthesizeSpeech(opts: {
  text: string;
  languageCode: TtsLanguage;
  gender?: 'female' | 'male';
  pace?: number;
  tracker?: Tracker;
}): Promise<{ audio: Buffer; mime: string; chars: number }> {
  const text = opts.text.slice(0, 2400);
  const speaker = SPEAKERS[opts.languageCode][opts.gender ?? 'female'];
  const json = await sarvamRequest<{ audios?: string[]; request_id?: string }>('/text-to-speech', {
    service: 'bulbul',
    model: 'bulbul:v4-flash',
    tracker: opts.tracker,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text,
      language_code: opts.languageCode,
      model: 'bulbul:v4-flash',
      speaker,
      pace: opts.pace ?? 1.0,
      speech_sample_rate: 22050,
      output_audio_codec: 'wav',
    }),
    timeoutMs: 60_000,
    estCost: () => estTtsCostInr(text.length),
    usageOf: () => ({ chars: text.length, language: opts.languageCode, speaker }),
  });
  const b64 = json.audios?.[0];
  if (!b64) throw new Error('Sarvam TTS returned no audio');
  return { audio: Buffer.from(b64, 'base64'), mime: 'audio/wav', chars: text.length };
}

/** Reads duration from a WAV header (PCM). Returns null for other formats. */
export function wavDurationSec(buffer: Buffer): number | null {
  try {
    if (buffer.length < 44) return null;
    if (buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WAVE') return null;
    let offset = 12;
    let byteRate = 0;
    let dataSize = 0;
    while (offset + 8 <= buffer.length) {
      const id = buffer.toString('ascii', offset, offset + 4);
      const size = buffer.readUInt32LE(offset + 4);
      if (id === 'fmt ') {
        byteRate = buffer.readUInt32LE ? buffer.readUInt32LE(offset + 16) : buffer.readUInt32LE(offset + 16);
      } else if (id === 'data') {
        dataSize = size;
        break;
      }
      offset += 8 + size + (size % 2);
    }
    if (byteRate > 0 && dataSize > 0) return dataSize / byteRate;
    return null;
  } catch {
    return null;
  }
}
