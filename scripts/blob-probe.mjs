import fs from 'node:fs';
import { put, get, del, head } from '@vercel/blob';

const env = {};
for (const f of ['.env.local', '.env']) {
  if (!fs.existsSync(f)) continue;
  for (const line of fs.readFileSync(f, 'utf8').split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#') || !t.includes('=')) continue;
    const i = t.indexOf('=');
    const k = t.slice(0, i).trim();
    const v = t.slice(i + 1).trim().replace(/^["']|["']$/g, '');
    if (!(k in env)) env[k] = v;
  }
}
if (!env.BLOB_READ_WRITE_TOKEN) {
  console.log('no token in env files');
  process.exit(1);
}
process.env.BLOB_READ_WRITE_TOKEN = env.BLOB_READ_WRITE_TOKEN;
const key = `probe/test-${Date.now()}.json`;
try {
  const p1 = await put(key, JSON.stringify({ v: 1 }), { access: 'private', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json' });
  console.log('put1', { etag: p1.etag, url: p1.url?.slice(0, 60) });
  const g1 = await get(key, { access: 'private', useCache: false });
  console.log('get1', g1 ? { statusCode: g1.statusCode, etag: g1.blob?.etag, contentType: g1.blob?.contentType } : null);
  const h1 = await head(key);
  console.log('head1', { etag: h1.etag, size: h1.size });
  try {
    const p2 = await put(key, JSON.stringify({ v: 2 }), { access: 'private', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json', ifMatch: g1.blob.etag });
    console.log('put2 ifMatch(get etag) OK', p2.etag);
  } catch (e) {
    console.log('put2 ifMatch(get etag) FAILED:', e.name, e.message);
  }
  try {
    const p3 = await put(key, JSON.stringify({ v: 3 }), { access: 'private', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json', ifMatch: h1.etag });
    console.log('put3 ifMatch(head etag) OK', p3.etag);
  } catch (e) {
    console.log('put3 ifMatch(head etag) FAILED:', e.name, e.message);
  }
  await del(key);
} catch (e) {
  console.log('ERR', e.name, e.message);
}
