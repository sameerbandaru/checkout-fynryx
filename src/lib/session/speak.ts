import { createHash } from 'node:crypto';
import { KEYS, getStore } from '@/lib/store';
import { buildComparison } from '@/lib/engine/compare';
import { buildComparisonInput } from '@/lib/engine/explain';
import { computeStay, formatDateShort, formatDuration } from '@/lib/engine/dates';
import { formatINR } from '@/lib/engine/money';
import type { ComparisonResult, SessionData } from '@/lib/engine/types';
import { translateText, numbersPreserved, type IndicLanguageCode } from '@/lib/sarvam/translate';
import { synthesizeSpeech, type TtsLanguage } from '@/lib/sarvam/speech';
import { loadSession, SessionNotFoundError } from './service';

/** Deterministic, plain-English spoken summary of the current comparison. */
export function summaryForSpeech(session: SessionData, comparison: ComparisonResult): string {
  const nameA = session.offers.A.name;
  const nameB = session.offers.B.name;
  const duration = formatDuration(comparison.stayMath);
  const name = (id: 'A' | 'B') => (id === 'A' ? nameA : nameB);

  if (comparison.status === 'winner' && comparison.dependableWinner) {
    const w = comparison.dependableWinner;
    const other = w === 'A' ? 'B' : 'A';
    const margin = comparison.marginRange;
    const marginText =
      margin && margin.minPaise !== margin.maxPaise
        ? `between ${formatINR(margin.minPaise)} and ${formatINR(margin.maxPaise)}`
        : formatINR(margin?.minPaise ?? 0);
    const pair = comparison.pairs.find((p) => p.winner === w);
    const basis = pair && pair.label !== 'Stated terms' ? ` ${pair.label}.` : '';
    const wScen = comparison.offers[w].scenarios[0];
    const oScen = comparison.offers[other].scenarios[0];
    const cash =
      wScen?.cost.upfrontPaise != null && oScen?.cost.upfrontPaise != null
        ? ` Cash due at move-in is ${formatINR(wScen.cost.upfrontPaise)} for ${name(w)}, against ${formatINR(oScen.cost.upfrontPaise)} for ${name(other)}.`
        : '';
    return `For ${duration}, ${name(w)} costs less by ${marginText}.${basis}${cash}`;
  }
  if (comparison.status === 'tie') {
    const net = comparison.pairs[0]?.aNetPaise ?? 0;
    return `For ${duration}, it is an exact tie: both offers cost ${formatINR(net)}.`;
  }
  if (comparison.status === 'unresolved') {
    const parts = comparison.pairs
      .filter((p) => p.winner)
      .map((p) => {
        const w = p.winner === 'tie' ? 'It is a tie' : `${name(p.winner as 'A' | 'B')} costs less by ${formatINR(p.marginPaise ?? 0)}`;
        return `${p.label}: ${w}`;
      });
    const tail = comparison.decisive
      ? ` The answer depends on one number: ${formatINR(comparison.decisive.thresholdPaise)}.`
      : '';
    return `No winner yet for ${duration}. ${parts.join('. ')}.${tail}`;
  }
  const reason = comparison.pairs[0]?.reason ?? 'some terms are missing';
  return `I can't compare yet for ${duration}. ${reason}`;
}

/** Translates + speaks the summary, cached by content hash so repeated playback costs nothing. */
export async function speakSummary(sessionId: string, language: TtsLanguage, checkOutOverride?: string): Promise<{ audio: Buffer; text: string; language: TtsLanguage }> {
  const session = await loadSession(sessionId);
  if (!session) throw new SessionNotFoundError();
  let comparison: ComparisonResult;
  if (checkOutOverride && /^\d{4}-\d{2}-\d{2}$/.test(checkOutOverride)) {
    try {
      computeStay(session.stay.checkIn, checkOutOverride);
      comparison = buildComparison(buildComparisonInput({ ...session, stay: { ...session.stay, checkOut: checkOutOverride } }));
    } catch {
      comparison = buildComparison(buildComparisonInput(session));
    }
  } else {
    comparison = buildComparison(buildComparisonInput(session));
  }

  const english = summaryForSpeech(session, comparison);
  let text = english;
  if (language !== 'en-IN') {
    const tr = await translateText({ input: english, source: 'en-IN', target: language as IndicLanguageCode, mode: 'formal' });
    if (numbersPreserved(english, tr.translatedText)) text = tr.translatedText;
  }

  const store = getStore();
  const hash = createHash('sha256').update(`${language}|${text}`).digest('hex').slice(0, 32);
  let audio = await store.getBinary(KEYS.ttsCache(hash));
  if (!audio) {
    const res = await synthesizeSpeech({ text, languageCode: language, gender: 'female', pace: 0.97 });
    audio = { data: res.audio, contentType: 'audio/wav' };
    await store.putBinary(KEYS.ttsCache(hash), res.audio, 'audio/wav');
  }
  return { audio: audio.data, text, language };
}

export { formatDateShort };
