/**
 * Generates the synthetic Telugu-English operator voice note with Sarvam Bulbul v4 Flash.
 * Clearly synthetic: a TTS voice, not a real person. Run: node scripts/make-sample-audio.mjs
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

const SCRIPT =
  'హలో బ్రదర్, నేను సాయి కృప పీజీ నుంచి మాట్లాడుతున్నా. మీకు నాలుగు నెలలు ఉన్నా పర్లేదు బ్రదర్. డిపాజిట్ మొత్తం ఇచ్చేస్తాం. రెంట్ ఎనిమిది వేలు, డిపాజిట్ పది వేలు. ఫోర్ మంత్స్ ఉన్నా ఫుల్ డిపాజిట్ రిటర్న్ చేస్తాం, టెన్షన్ లేదు. రూమ్ వచ్చి చూసుకోండి బ్రదర్.';

const res = await fetch('https://api.sarvam.ai/text-to-speech', {
  method: 'POST',
  headers: { 'api-subscription-key': env.SARVAM_API_KEY, 'Content-Type': 'application/json' },
  body: JSON.stringify({
    text: SCRIPT,
    language_code: 'te-IN',
    model: 'bulbul:v4-flash',
    speaker: 'tarun_te_narration',
    pace: 0.95,
    speech_sample_rate: 16000,
    output_audio_codec: 'wav',
  }),
});
const json = await res.json();
if (!res.ok) {
  console.error(json);
  process.exit(1);
}
const out = path.resolve('fixtures/sample/voice-note-A.wav');
fs.writeFileSync(out, Buffer.from(json.audios[0], 'base64'));
fs.writeFileSync(path.resolve('fixtures/sample/voice-note-A.script.txt'), SCRIPT + '\n');
console.log('wrote', out, fs.statSync(out).size, 'bytes');
