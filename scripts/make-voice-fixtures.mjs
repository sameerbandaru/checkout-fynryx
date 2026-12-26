/**
 * Generates short synthetic voice fixtures for the voice-input features (Sarvam Bulbul TTS):
 *  - fixtures/sample/stay-voice-te.wav      Telugu stay description ("1 Jan to 1 May in Hyderabad")
 *  - fixtures/sample/stay-voice-hi.wav      Hindi stay description ("1 Feb to 1 Jun")
 *  - fixtures/sample/operator-reply-voice.wav  Telugu-English voice reply with a specific deduction
 * All synthetic. Run: node scripts/make-voice-fixtures.mjs
 */
import fs from 'node:fs';
import path from 'node:path';

const env = Object.fromEntries(
  fs
    .readFileSync('.env', 'utf8')
    .split(/\r?\n/)
    .filter((l) => l && !l.startsWith('#') && l.includes('='))
    .map((l) => {
      const i = l.indexOf('=');
      return [l.slice(0, i), l.slice(i + 1).trim().replace(/^["']|["']$/g, '')];
    }),
);

const OUT = path.resolve('fixtures/sample');

const clips = [
  {
    file: 'stay-voice-te.wav',
    text: 'హలో, నేను జనవరి ఒకటి నుంచి మే ఒకటి వరకు హైదరాబాద్‌లో ఉండబోతున్నాను.',
    language_code: 'te-IN',
    speaker: 'kavitha_te_conversation',
  },
  {
    file: 'stay-voice-hi.wav',
    text: 'मैं एक फरवरी को शिफ्ट होऊंगा और पहली जून को जाऊंगा।',
    language_code: 'hi-IN',
    speaker: 'ishita_hi_ads',
  },
  {
    file: 'operator-reply-voice.wav',
    text: '₹2,500 will be deducted from the deposit. డిపాజిట్ నుంచి 2,500 కట్ అవుతుంది.',
    language_code: 'te-IN',
    speaker: 'tarun_te_narration',
  },
];

for (const c of clips) {
  const res = await fetch('https://api.sarvam.ai/text-to-speech', {
    method: 'POST',
    headers: { 'api-subscription-key': env.SARVAM_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text: c.text,
      language_code: c.language_code,
      model: 'bulbul:v4-flash',
      speaker: c.speaker,
      pace: 0.95,
      speech_sample_rate: 16000,
      output_audio_codec: 'wav',
    }),
  });
  const json = await res.json();
  if (!res.ok) {
    console.error(c.file, json);
    process.exit(1);
  }
  const buf = Buffer.from(json.audios[0], 'base64');
  fs.writeFileSync(path.join(OUT, c.file), buf);
  fs.writeFileSync(path.join(OUT, c.file.replace(/\.wav$/, '.script.txt')), c.text + '\n');
  console.log('wrote', c.file, buf.length, 'bytes');
}
