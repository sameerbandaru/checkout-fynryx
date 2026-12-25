import fs from 'node:fs';
const env = Object.fromEntries(fs.readFileSync('.env','utf8').split(/\r?\n/).filter(Boolean).filter(l=>!l.startsWith('#')).map(l=>{const i=l.indexOf('=');return [l.slice(0,i), l.slice(i+1).trim().replace(/^["']|["']$/g,'')];}));
const key = env.SARVAM_API_KEY;
console.log('key present:', !!key, 'length:', key?.length);
const res = await fetch('https://api.sarvam.ai/v1/models', { headers: { 'api-subscription-key': key } });
console.log('status', res.status);
console.log((await res.text()).slice(0, 1500));
