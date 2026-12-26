import { formatINR } from '@/lib/engine/money';
import type { Claim } from '@/lib/engine/types';

export type LabelLang = 'te-IN' | 'hi-IN';

/**
 * Deterministic Telugu/Hindi labels for structured claim values.
 * Used instead of machine translation so amounts and lock-in numbers are always shown from the
 * data itself (Mayura sometimes writes digits as words, which our number check rejects).
 * Returns null for free-text values, which fall back to translation.
 */
export function claimLabelLocalized(
  claim: Pick<Claim, 'value' | 'basis' | 'scope' | 'revisionId'>,
  lang: LabelLang,
): string | null {
  const v = claim.value;
  const te = lang === 'te-IN';
  const isScopedRevision =
    claim.basis === 'revision' && !!claim.scope && (!!claim.scope.checkIn || !!claim.scope.checkOut);
  const isMessage = claim.basis === 'message';

  switch (v.kind) {
    case 'money':
      return te ? `నెలకు ${formatINR(v.amountPaise)}` : `${formatINR(v.amountPaise)} प्रति माह`;

    case 'deposit': {
      const amt = formatINR(v.amountPaise);
      if (v.describedRefundable === true) {
        return te ? `${amt} డిపాజిట్ (రిఫండ్ అయ్యేదిగా చెప్పారు)` : `${amt} डिपॉज़िट (वापसी योग्य बताया गया)`;
      }
      if (v.describedRefundable === false) {
        return te ? `${amt} డిపాజిట్ (రిఫండ్ కానిది)` : `${amt} डिपॉज़िट (वापसी रहित)`;
      }
      return te ? `${amt} డిపాజిట్` : `${amt} डिपॉज़िट`;
    }

    case 'deduction_rule': {
      const r = v.rule;
      if (isScopedRevision) {
        if (r.kind === 'none') return te ? 'ఈ స్టేకు పూర్తి డిపాజిట్ తిరిగి' : 'इस स्टे पर पूरा डिपॉज़िट वापस';
        if (r.kind === 'fixed_before_months') {
          return te
            ? `ఈ స్టే కోసం డిపాజిట్ నుంచి ${formatINR(r.amountPaise)} కట్`
            : `इस स्टे के लिए डिपॉज़िट से ${formatINR(r.amountPaise)} कटौती`;
        }
        if (r.kind === 'full_deposit_before_months') {
          return te ? 'ఈ స్టేకు పూర్తి డిపాజిట్ రద్దు' : 'इस स्टे पर पूरा डिपॉज़िट ज़ब्त';
        }
      }
      if (isMessage) {
        if (r.kind === 'none') {
          return te ? 'ఆపరేటర్ సందేశం: పూర్తి డిపాజిట్ తిరిగి (రాతపూర్వకంగా కాదు)' : 'ऑपरेटर मैसेज: पूरा डिपॉज़िट वापस (लिखित में नहीं)';
        }
        if (r.kind === 'fixed_before_months') {
          return te
            ? `ఆపరేటర్ సందేశం: డిపాజిట్ నుంచి ${formatINR(r.amountPaise)} కట్ (రాతపూర్వకంగా కాదు)`
            : `ऑपरेटर मैसेज: डिपॉज़िट से ${formatINR(r.amountPaise)} कटौती (लिखित में नहीं)`;
        }
      }
      switch (r.kind) {
        case 'none':
          return te ? 'ఎప్పుడు వెళ్లినా పూర్తి డిపాజిట్ తిరిగి ఇస్తారు' : 'जब भी जाएँ, पूरा डिपॉज़िट वापस मिलेगा';
        case 'full_deposit_before_months':
          return te
            ? `${r.months} నెలల ముందే వెళ్తే పూర్తి డిపాజిట్ రద్దు`
            : `${r.months} महीने से पहले छोड़ें तो पूरा डिपॉज़िट ज़ब्त`;
        case 'fixed_before_months':
          return te
            ? `${r.months} నెలల ముందే వెళ్తే డిపాజిట్ నుంచి ${formatINR(r.amountPaise)} కట్`
            : `${r.months} महीने से पहले छोड़ें तो डिपॉज़िट से ${formatINR(r.amountPaise)} कटौती`;
        case 'unknown_before_months':
          return te
            ? `${r.months} నెలల తర్వాత డిపాజిట్ తిరిగి; ముందు గురించి చెప్పలేదు`
            : `${r.months} महीने के बाद डिपॉज़िट वापस; पहले का ज़िक्र नहीं`;
        case 'unknown':
          return te ? 'ముందుగా ఖాళీ చేస్తే డిపాజిట్ నియమం స్పష్టంగా లేదు' : 'जल्दी छोड़ने पर डिपॉज़िट नियम साफ़ नहीं';
      }
      break;
    }

    case 'months':
      return te ? `కనీస స్టే: ${v.months} నెలలు` : `न्यूनतम स्टे: ${v.months} महीने`;

    case 'days':
      return te ? `నోటీసు కాలం: ${v.days} రోజులు` : `नोटिस अवधि: ${v.days} दिन`;

    case 'fees': {
      const extra = v.fees.items.filter((i) => !i.includedInRent);
      if (extra.length === 0) return te ? 'ఇతర ఛార్జీలు లేవు' : 'कोई अन्य शुल्क नहीं';
      return extra
        .map(
          (f) =>
            `${f.label} ${formatINR(f.amountPaise)}${f.cadence === 'monthly' ? (te ? '/నెల' : '/माह') : te ? ' (ఒకసారి)' : ' (एक बार)'}`,
        )
        .join(' + ');
    }

    case 'text':
      return null;
  }
  return null;
}
