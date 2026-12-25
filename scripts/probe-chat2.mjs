import fs from 'node:fs';
const env = Object.fromEntries(
  fs.readFileSync('.env', 'utf8').split(/\r?\n/).filter((l) => l && l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]),
);
const KEY = env.SARVAM_API_KEY;
const t0 = Date.now();
const r = await fetch('https://api.sarvam.ai/v2/chat/completions', {
  method: 'POST',
  headers: { 'api-subscription-key': KEY, 'Content-Type': 'application/json' },
  body: JSON.stringify({ model: 'sarvam-105b', messages: [{ role: 'user', content: 'Return JSON {"ok":true}' }], max_tokens: 100, temperature: 0, reasoning_effort: 'none' }),
});
const txt = await r.text();
console.log('chat status', r.status, Date.now() - t0, 'ms', txt.slice(0, 300));
const t1 = Date.now();
const r2 = await fetch('https://api.sarvam.ai/text-lid', {
  method: 'POST',
  headers: { 'api-subscription-key': KEY, 'Content-Type': 'application/json' },
  body: JSON.stringify({ input: 'Rent is 8000 per month' }),
});
console.log('lid status', r2.status, Date.now() - t1, 'ms', (await r2.text()).slice(0, 200));
