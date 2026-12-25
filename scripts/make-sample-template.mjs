/**
 * Builds the committed fallback template from the latest real local sample run.
 * The template holds genuine Sarvam outputs (transcripts, Document AI fields, claims, findings)
 * produced by a live run; it is only used, clearly labelled, when live providers are unavailable.
 * Run: node scripts/make-sample-template.mjs
 */
import fs from 'node:fs';
import path from 'node:path';

const dir = path.resolve('.data/sessions');
const candidates = [];
for (const id of fs.readdirSync(dir)) {
  const f = path.join(dir, id, 'session.json');
  if (!fs.existsSync(f)) continue;
  try {
    const s = JSON.parse(fs.readFileSync(f, 'utf8'));
    if (s.isSample && s.evidence?.length === 5 && s.replies?.length === 0 && s.operatorRequests?.length === 0 && s.claims?.length >= 20) {
      candidates.push(s);
    }
  } catch {
    // ignore
  }
}
if (candidates.length === 0) {
  console.error('No clean sample session found in .data/sessions. Run the sample first.');
  process.exit(1);
}
candidates.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
const s = candidates[0];
delete s.id;
delete s.replay;
s.operatorRequests = [];
s.replies = [];
s.selectedRevision = {};
s.resolutions = {};
const out = path.resolve('fixtures/cached-results/sample-session-template.json');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(s, null, 1));
console.log('wrote', out, 'from session updated', s.updatedAt, '· claims', s.claims.length, '· findings', s.findings.length);
