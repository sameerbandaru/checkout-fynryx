import fs from 'node:fs';
import path from 'node:path';
import { KEYS, getStore } from '@/lib/store';
import { randomId } from '@/lib/ids';
import { addEvidence, createSession, loadSession } from './service';
import type { SessionData } from '@/lib/engine/types';

const SAMPLE_DIR = path.resolve(process.cwd(), 'fixtures', 'sample');
const TEMPLATE_FILE = path.resolve(process.cwd(), 'fixtures', 'cached-results', 'sample-session-template.json');

export const SAMPLE_STAY = { checkIn: '2027-01-01', checkOut: '2027-05-01', city: 'Hyderabad' };

export function readSampleFile(name: string): { buffer: Buffer; filename: string; mime: string } {
  const safe = path.basename(name);
  const full = path.join(SAMPLE_DIR, safe);
  const buffer = fs.readFileSync(full);
  const mime = safe.endsWith('.wav')
    ? 'audio/wav'
    : safe.endsWith('.png')
      ? 'image/png'
      : safe.endsWith('.pdf')
        ? 'application/pdf'
        : 'text/plain';
  return { buffer, filename: safe, mime };
}

/** Removes per-session secrets/state so a real run can be reused as a template. */
function sanitizeTemplate(session: SessionData): SessionData {
  const clone: SessionData = JSON.parse(JSON.stringify(session));
  clone.operatorRequests = [];
  clone.replies = [];
  clone.selectedRevision = {};
  clone.resolutions = {};
  delete clone.replay;
  return clone;
}

/**
 * Creates the one-click sample: "the ₹2,800 question".
 * Every artifact is synthetic and clearly labelled. Files pass through the same live pipeline
 * as user uploads; identical files reuse a cached provider result that came from a real call.
 * If a provider is unavailable, the sample falls back to the last saved real run and says so.
 */
export async function createSampleSession(): Promise<SessionData> {
  // Test hook: exercise the saved-real-run fallback without taking the provider down.
  if (process.env.FORCE_SAMPLE_REPLAY === '1') {
    const forced = await loadSavedSample('forced replay (test)');
    if (forced) return forced;
  }
  try {
    const session = await createSampleLive();
    // Keep the successful real run as a fallback template (store cache + best-effort local file).
    try {
      const tpl = sanitizeTemplate(session);
      await getStore().putJSON(KEYS.sampleTemplate(), tpl);
    } catch {
      // non-fatal
    }
    return session;
  } catch (e) {
    const reason = e instanceof Error ? e.message : 'live provider unavailable';
    const fallback = await loadSavedSample(reason);
    if (fallback) return fallback;
    throw e;
  }
}

async function createSampleLive(): Promise<SessionData> {
  const session = await createSession({
    stay: SAMPLE_STAY,
    offers: {
      A: { name: 'Sai Krupa PG', location: 'Madhapur, Hyderabad', synthetic: true },
      B: { name: 'Lakeview PG', location: 'Gachibowli, Hyderabad', synthetic: true },
    },
    isSample: true,
    sampleId: '2800-question',
  });
  const id = session.id;

  const listingA = fs.readFileSync(path.join(SAMPLE_DIR, 'listing-A.txt'), 'utf8');
  const listingB = fs.readFileSync(path.join(SAMPLE_DIR, 'listing-B.txt'), 'utf8');
  const voice = readSampleFile('voice-note-A.wav');
  const docA = readSampleFile('agreement-A.png');
  const docB = readSampleFile('agreement-B.png');

  await addEvidence(id, { offerId: 'A', kind: 'text', text: listingA, title: 'PG A listing', language: 'en-IN', synthetic: true });
  await addEvidence(id, { offerId: 'B', kind: 'text', text: listingB, title: 'PG B listing', language: 'en-IN', synthetic: true });
  await addEvidence(id, { offerId: 'A', kind: 'voice', buffer: voice.buffer, filename: voice.filename, mime: voice.mime, language: 'te-IN', title: 'Operator voice note (synthetic)', synthetic: true });
  await addEvidence(id, { offerId: 'A', kind: 'document', buffer: docA.buffer, filename: docA.filename, mime: docA.mime, title: 'Licence agreement (synthetic)', synthetic: true });
  await addEvidence(id, { offerId: 'B', kind: 'document', buffer: docB.buffer, filename: docB.filename, mime: docB.mime, title: 'Accommodation terms (synthetic)', synthetic: true });

  return (await loadSession(id)) ?? session;
}

async function readTemplate(): Promise<SessionData | null> {
  try {
    const cached = await getStore().getJSON<SessionData>(KEYS.sampleTemplate());
    if (cached && cached.evidence?.length) return cached;
  } catch {
    // ignore
  }
  try {
    if (fs.existsSync(TEMPLATE_FILE)) {
      const raw = fs.readFileSync(TEMPLATE_FILE, 'utf8');
      const tpl = JSON.parse(raw) as SessionData;
      if (tpl.evidence?.length) return tpl;
    }
  } catch {
    // ignore
  }
  return null;
}

/** Clones a saved real run into a fresh session, clearly labelled as saved results (not live). */
async function loadSavedSample(reason: string): Promise<SessionData | null> {
  const tpl = await readTemplate();
  if (!tpl) return null;
  const now = new Date().toISOString();
  const id = randomId('ses', 18);
  const savedAt = tpl.updatedAt ?? tpl.createdAt ?? now;
  const clone: SessionData = JSON.parse(JSON.stringify(tpl));
  clone.id = id;
  clone.createdAt = now;
  clone.updatedAt = now;
  clone.version = (tpl.version ?? 1) + 1;
  clone.operatorRequests = [];
  clone.replies = [];
  clone.selectedRevision = {};
  clone.resolutions = {};
  clone.replay = { savedAt, reason: reason.slice(0, 200) };
  clone.evidence = clone.evidence.map((ev) => ({
    ...ev,
    processing: {
      mode: 'cached',
      model: ev.processing?.model,
      processedAt: ev.processing?.processedAt ?? savedAt,
      cachedFrom: savedAt,
      note: `Saved real result from a live run on ${savedAt.slice(0, 10)} — live AI processing was unavailable when this sample opened.`,
    },
  }));
  // Copy the sample's original files into this session so the evidence inspector still works.
  for (const ev of clone.evidence) {
    if (ev.kind !== 'voice' && ev.kind !== 'document') continue;
    try {
      const name = ev.filename ?? (ev.kind === 'voice' ? 'voice-note-A.wav' : 'agreement-A.png');
      const src = readSampleFile(name);
      const ext = (name.split('.').pop() ?? (ev.kind === 'voice' ? 'wav' : 'png')).toLowerCase();
      await getStore().putBinary(KEYS.media(id, ev.id, `${ev.id}.${ext}`), src.buffer, src.mime);
    } catch {
      // Media unavailable: the transcript and extracted terms are still shown.
    }
  }
  clone.history = [
    ...(clone.history ?? []),
    {
      id: randomId('h'),
      at: now,
      version: clone.version,
      type: 'session_created',
      summary: 'Saved real run loaded — the live AI service was unavailable when the sample was opened',
      detail: 'Transcription, extraction and conflict analysis below were produced by a live Sarvam run; nothing is presented as live processing.',
    },
  ];
  await getStore().putJSON(KEYS.session(id), clone);
  return clone;
}
