/**
 * Verifies the saved-real-run fallback for the sample: when live providers are unavailable,
 * the sample loads the last real run clearly labelled as saved (never presented as live).
 * Uses the local file store only (no network).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createSampleSession } from '@/lib/session/demo';
import { deleteSession, getComparison, loadSession } from '@/lib/session/service';
import { rupeesToPaise } from '@/lib/engine/money';

describe('sample fallback when providers are unavailable', () => {
  let id = '';
  const prev = process.env.FORCE_SAMPLE_REPLAY;

  beforeAll(async () => {
    process.env.FORCE_SAMPLE_REPLAY = '1';
    const s = await createSampleSession();
    id = s.id;
  });

  afterAll(async () => {
    if (prev === undefined) delete process.env.FORCE_SAMPLE_REPLAY;
    else process.env.FORCE_SAMPLE_REPLAY = prev;
    if (id) await deleteSession(id);
  });

  it('loads a saved real run and labels it honestly', async () => {
    const s = (await loadSession(id))!;
    expect(s.isSample).toBe(true);
    expect(s.replay).toBeTruthy();
    expect(s.replay?.reason).toContain('forced replay');
    expect(s.evidence).toHaveLength(5);
    for (const ev of s.evidence) {
      expect(ev.processing.mode).toBe('cached');
      expect(ev.processing.note).toContain('Saved real result');
    }
    expect(s.history.some((h) => h.summary.includes('Saved real run loaded'))).toBe(true);
    expect(s.operatorRequests).toHaveLength(0);
  });

  it('copies the sample media into the replayed session so the inspector still works', async () => {
    const s = (await loadSession(id))!;
    const { getStore, KEYS } = await import('@/lib/store');
    const voice = s.evidence.find((e) => e.kind === 'voice')!;
    const ext = (voice.filename ?? 'x.wav').split('.').pop();
    const bin = await getStore().getBinary(KEYS.media(id, voice.id, `${voice.id}.${ext}`));
    expect(bin).not.toBeNull();
    expect(bin!.data.length).toBeGreaterThan(10_000);
    const doc = s.evidence.find((e) => e.kind === 'document')!;
    const dext = (doc.filename ?? 'x.png').split('.').pop();
    expect(await getStore().getBinary(KEYS.media(id, doc.id, `${doc.id}.${dext}`))).not.toBeNull();
  });

  it('keeps the same real comparison and threshold', async () => {
    const s = (await loadSession(id))!;
    const cmp = getComparison(s);
    expect(cmp.status).toBe('unresolved');
    expect(cmp.decisive?.thresholdPaise).toBe(rupeesToPaise(2800));
    const written = cmp.pairs.find((p) => p.label.includes('written agreement'))!;
    const promise = cmp.pairs.find((p) => p.label.includes('voice promise'))!;
    expect(written.winner).toBe('B');
    expect(written.marginPaise).toBe(rupeesToPaise(7200));
    expect(promise.winner).toBe('A');
    expect(promise.marginPaise).toBe(rupeesToPaise(2800));
  });
});
