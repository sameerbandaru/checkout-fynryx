import fs from 'node:fs';
const env = Object.fromEntries(fs.readFileSync('.env','utf8').split(/\r?\n/).filter(Boolean).filter(l=>!l.startsWith('#')).map(l=>{const i=l.indexOf('=');return [l.slice(0,i), l.slice(i+1).trim().replace(/^["']|["']$/g,'')];}));
const KEY = env.SARVAM_API_KEY;
const H = { 'api-subscription-key': KEY, 'Content-Type': 'application/json' };

async function timed(name, fn) {
  const t0 = Date.now();
  try { const r = await fn(); console.log(`[${name}] ${Date.now()-t0}ms`, JSON.stringify(r).slice(0, 700)); return r; }
  catch (e) { console.log(`[${name}] ERROR`, e.message); }
}

// 1. TTS Telugu
const tts = await timed('tts-te', async () => {
  const r = await fetch('https://api.sarvam.ai/text-to-speech', { method:'POST', headers:H, body: JSON.stringify({
    text: 'నాలుగు నెలలు ఉన్నా పర్లేదు బ్రదర్. డిపాజిట్ మొత్తం ఇచ్చేస్తాం.',
    language_code: 'te-IN', model: 'bulbul:v4-flash', speaker: 'kavitha_te_conversation', speech_sample_rate: 16000, output_audio_codec: 'wav'
  })});
  const j = await r.json();
  if (!r.ok) return { status: r.status, body: j };
  fs.mkdirSync('scripts/tmp', { recursive: true });
  const buf = Buffer.from(j.audios[0], 'base64');
  fs.writeFileSync('scripts/tmp/probe-te.wav', buf);
  return { status: r.status, bytes: buf.length, keys: Object.keys(j) };
});

// 2. STT on it
if (tts && tts.bytes) {
  await timed('stt-te', async () => {
    const fd = new FormData();
    fd.append('file', new Blob([fs.readFileSync('scripts/tmp/probe-te.wav')], { type: 'audio/wav' }), 'probe-te.wav');
    fd.append('model', 'saaras:v4'); fd.append('mode', 'codemix'); fd.append('language_code', 'te-IN'); fd.append('timestamp_granularity', 'word');
    const r = await fetch('https://api.sarvam.ai/speech-to-text', { method:'POST', headers:{'api-subscription-key': KEY}, body: fd });
    const j = await r.json();
    return { status: r.status, transcript: j.transcript, nwords: j.words?.length, first: j.words?.slice(0,4), err: j.error };
  });
}

// 3. Chat sarvam-105b
await timed('chat-105b', async () => {
  const r = await fetch('https://api.sarvam.ai/v2/chat/completions', { method:'POST', headers:H, body: JSON.stringify({
    model: 'sarvam-105b', messages: [{ role:'user', content:'Reply with exactly: ok' }], max_tokens: 20, temperature: 0
  })});
  const j = await r.json();
  return { status: r.status, content: j.choices?.[0]?.message?.content, usage: j.usage, err: j.error || j.detail };
});

// 4. Prism
await timed('prism', async () => {
  const r = await fetch('https://api.sarvam.ai/v2/systemone', { method:'POST', headers:H, body: JSON.stringify({
    model: 'sarvam-prism',
    state: 'Written clause: The security deposit is forfeited if the tenant vacates before six months. Voice note: Staying four months is fine, full deposit will be returned.',
    questions: { conflicts: { type:'noul', instructions:'Do the written clause and the voice promise conflict about the deposit?' } }
  })});
  const j = await r.json();
  return { status: r.status, answers: j.answers, usage: j.usage, err: j.error || j.detail };
});

// 5. Translate
await timed('translate', async () => {
  const r = await fetch('https://api.sarvam.ai/translate', { method:'POST', headers:H, body: JSON.stringify({
    input: 'If I check in on 1 January and leave on 1 May after giving the required notice, how much of my ₹10,000 deposit will you deduct in total?',
    source_language_code: 'en-IN', target_language_code: 'te-IN', model: 'mayura:v1', mode: 'formal'
  })});
  const j = await r.json();
  return { status: r.status, translated: j.translated_text, err: j.error || j.detail };
});
