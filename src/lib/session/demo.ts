import fs from 'node:fs';
import path from 'node:path';
import { addEvidence, createSession } from './service';
import type { SessionData } from '@/lib/engine/types';

const SAMPLE_DIR = path.resolve(process.cwd(), 'fixtures', 'sample');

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

export function safeSampleName(name: string): string | null {
  return null;
}

/**
 * Creates the one-click sample: "the ₹2,800 question".
 * Every artifact is synthetic and clearly labelled. Files pass through the same live pipeline
 * as user uploads; identical files reuse a cached provider result that came from a real call.
 */
export async function createSampleSession(): Promise<SessionData> {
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

  await addEvidence(id, {
    offerId: 'A',
    kind: 'text',
    text: listingA,
    title: 'PG A listing',
    language: 'en-IN',
    synthetic: true,
  });
  await addEvidence(id, {
    offerId: 'B',
    kind: 'text',
    text: listingB,
    title: 'PG B listing',
    language: 'en-IN',
    synthetic: true,
  });
  await addEvidence(id, {
    offerId: 'A',
    kind: 'voice',
    buffer: voice.buffer,
    filename: voice.filename,
    mime: voice.mime,
    language: 'te-IN',
    title: 'Operator voice note (synthetic)',
    synthetic: true,
  });
  await addEvidence(id, {
    offerId: 'A',
    kind: 'document',
    buffer: docA.buffer,
    filename: docA.filename,
    mime: docA.mime,
    title: 'Licence agreement (synthetic)',
    synthetic: true,
  });
  await addEvidence(id, {
    offerId: 'B',
    kind: 'document',
    buffer: docB.buffer,
    filename: docB.filename,
    mime: docB.mime,
    title: 'Accommodation terms (synthetic)',
    synthetic: true,
  });

  // Reload to get the final saved state.
  const { loadSession } = await import('./service');
  return (await loadSession(id)) ?? session;
}
