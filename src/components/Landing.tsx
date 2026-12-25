'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { SiteHeader } from './SiteHeader';
import { Button, Card, Eyebrow, Field, Icon, Stamp, inputClass } from './ui';
import { ApiError, apiFetch, jsonBody } from '@/lib/client/api';

const SAMPLE_STAGES = [
  'Listening to the operator’s Telugu voice note…',
  'Reading the listing and the agreement photo…',
  'Finding where the promise and clause 13 disagree…',
  'Working out what leaving early really costs…',
];

export function Landing() {
  const router = useRouter();
  const [loadingSample, setLoadingSample] = React.useState(false);
  const [stage, setStage] = React.useState(0);
  const [error, setError] = React.useState<string | null>(null);
  const [showStart, setShowStart] = React.useState(false);
  const [starting, setStarting] = React.useState(false);
  const [checkIn, setCheckIn] = React.useState('2027-01-01');
  const [checkOut, setCheckOut] = React.useState('2027-05-01');
  const [nameA, setNameA] = React.useState('');
  const [nameB, setNameB] = React.useState('');
  const [city, setCity] = React.useState('');
  const [startError, setStartError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!loadingSample) return;
    setStage(0);
    const t = setInterval(() => setStage((s) => Math.min(s + 1, SAMPLE_STAGES.length - 1)), 2600);
    return () => clearInterval(t);
  }, [loadingSample]);

  async function openSample() {
    setError(null);
    setLoadingSample(true);
    try {
      const res = await apiFetch<{ session: { id: string } }>('/api/demo/sample', { method: 'POST' });
      router.push(`/c/${res.session.id}`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not open the sample. Please try again.');
      setLoadingSample(false);
    }
  }

  async function startOwn(e: React.FormEvent) {
    e.preventDefault();
    setStartError(null);
    setStarting(true);
    try {
      const res = await apiFetch<{ session: { id: string } }>('/api/sessions', {
        method: 'POST',
        ...jsonBody({ checkIn, checkOut, city: city || undefined, offers: { A: { name: nameA || undefined }, B: { name: nameB || undefined } } }),
      });
      router.push(`/c/${res.session.id}`);
    } catch (err) {
      setStartError(err instanceof ApiError ? err.message : 'Could not start the comparison.');
      setStarting(false);
    }
  }

  return (
    <div className="min-h-full">
      <SiteHeader
        right={
          <>
            <a href="#how" className="hidden rounded-lg px-3 py-2 text-sm text-ink-2 hover:text-ink sm:inline-flex">
              How it works
            </a>
            <Button variant="secondary" size="sm" onClick={openSample} loading={loadingSample}>
              Open sample
            </Button>
          </>
        }
      />

      <main>
        {/* Hero */}
        <section className="paper-grain border-b border-rule">
          <div className="mx-auto grid w-full max-w-6xl gap-10 px-4 pb-14 pt-10 sm:px-6 sm:pt-16 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:gap-14 lg:pb-20">
            <div>
              <Eyebrow>Before you pay the deposit</Eyebrow>
              <h1 className="mt-4 font-display text-[40px] font-semibold leading-[1.04] tracking-[-0.01em] sm:text-[54px] lg:text-[60px]" style={{ fontWeight: 600 }}>
                Know what it costs to <span className="ink-underline">leave</span> before you move in.
              </h1>
              <p className="mt-5 max-w-xl text-[17px] leading-relaxed text-ink-2">
                A PG can look cheaper every month and still cost more by the time you leave. CHECKOUT reads the listing, the operator’s voice note and the agreement — then shows which offer really costs less, what is still unresolved, and the one question that decides it.
              </p>

              <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
                <Button variant="primary" size="lg" onClick={openSample} loading={loadingSample} iconRight={loadingSample ? undefined : 'arrow-right'} className="w-full sm:w-auto">
                  {loadingSample ? 'Reading the sample…' : 'Open the ₹2,800 sample'}
                </Button>
                <Button variant="secondary" size="lg" onClick={() => setShowStart((v) => !v)} className="w-full sm:w-auto" aria-expanded={showStart}>
                  Start with my own stay
                </Button>
              </div>
              {loadingSample ? (
                <div className="mt-4 flex items-center gap-2 text-sm text-ink-2" role="status">
                  <span className="h-2 w-2 rounded-full bg-exit animate-pulse-dot" />
                  {SAMPLE_STAGES[stage]}
                </div>
              ) : null}
              {error ? (
                <div className="mt-4 rounded-lg border border-stamp/30 bg-stamp-tint px-3 py-2.5 text-sm text-stamp-2" role="alert">
                  {error}
                </div>
              ) : null}
              <p className="mt-4 font-mono text-[11px] uppercase tracking-[0.1em] text-ink-3">
                No login · Synthetic sample clearly labelled · Telugu, Hindi & English
              </p>

              {showStart ? (
                <form onSubmit={startOwn} className="mt-6 rounded-xl border border-rule bg-surface p-4 shadow-slip sm:p-5 animate-rise">
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="font-display text-lg font-semibold">Your stay</h2>
                    <span className="text-xs text-ink-3">You can change everything later</span>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Check-in" htmlFor="ci">
                      <input id="ci" type="date" required value={checkIn} onChange={(e) => setCheckIn(e.target.value)} className={inputClass} />
                    </Field>
                    <Field label="Check-out (exclusive)" htmlFor="co">
                      <input id="co" type="date" required value={checkOut} onChange={(e) => setCheckOut(e.target.value)} className={inputClass} />
                    </Field>
                    <Field label="PG A name" htmlFor="na">
                      <input id="na" placeholder="e.g. Sai Krupa PG" value={nameA} onChange={(e) => setNameA(e.target.value)} className={inputClass} maxLength={60} />
                    </Field>
                    <Field label="PG B name" htmlFor="nb">
                      <input id="nb" placeholder="e.g. Lakeview PG" value={nameB} onChange={(e) => setNameB(e.target.value)} className={inputClass} maxLength={60} />
                    </Field>
                    <Field label="City (optional)" htmlFor="city" className="sm:col-span-2">
                      <input id="city" placeholder="e.g. Hyderabad" value={city} onChange={(e) => setCity(e.target.value)} className={inputClass} maxLength={60} />
                    </Field>
                  </div>
                  {startError ? <div className="mt-3 rounded-lg border border-stamp/30 bg-stamp-tint px-3 py-2 text-sm text-stamp-2" role="alert">{startError}</div> : null}
                  <div className="mt-4 flex items-center gap-3">
                    <Button type="submit" variant="primary" loading={starting} iconRight={starting ? undefined : 'arrow-right'}>
                      Start comparison
                    </Button>
                    <span className="text-xs text-ink-3">Next: add a listing, voice note or agreement photo.</span>
                  </div>
                </form>
              ) : null}
            </div>

            {/* The slip */}
            <div className="relative mx-auto w-full max-w-[460px] lg:mx-0 lg:justify-self-end">
              <div className="absolute -top-3 left-1/2 z-10 h-6 w-28 -translate-x-1/2 rotate-[-2deg] rounded-[2px] bg-[#e7d9b4]/80 shadow-sm backdrop-blur-[1px]" aria-hidden="true" />
              <div className="scallop rounded-t-lg border border-rule bg-surface px-5 pb-9 pt-7 shadow-lift sm:px-7" style={{ ['--scallop-color' as string]: 'var(--color-surface)' }}>
                <div className="flex items-start justify-between gap-3 border-b border-dashed border-rule-strong pb-3">
                  <div>
                    <div className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-ink-3">Checkout slip · sample</div>
                    <div className="mt-1 font-mono text-[13px] font-medium text-ink">HYDERABAD · 1 JAN → 1 MAY 2027 · 4 MONTHS</div>
                  </div>
                  <Stamp tone="stamp" className="animate-stamp mt-0.5">No winner yet</Stamp>
                </div>

                <div className="grid grid-cols-2 gap-5 pt-4">
                  <div>
                    <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-carbon">PG A · Sai Krupa</div>
                    <div className="mt-2 space-y-1.5 text-[13px]">
                      <div className="flex items-baseline"><span>Rent 4 × ₹8,000</span><span className="leader" /><span className="tnum">₹32,000</span></div>
                      <div className="flex items-baseline text-stamp"><span>Deposit forfeited</span><span className="leader" /><span className="tnum">₹10,000</span></div>
                      <div className="flex items-baseline border-t border-ink/70 pt-1.5 font-semibold"><span>Total</span><span className="leader" /><span className="tnum font-display text-[19px]">₹42,000</span></div>
                    </div>
                  </div>
                  <div>
                    <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[#b4551f]">PG B · Lakeview</div>
                    <div className="mt-2 space-y-1.5 text-[13px]">
                      <div className="flex items-baseline"><span>Rent 4 × ₹8,700</span><span className="leader" /><span className="tnum">₹34,800</span></div>
                      <div className="flex items-baseline text-ink-3"><span>Deposit refunded</span><span className="leader" /><span className="tnum">₹0</span></div>
                      <div className="flex items-baseline border-t border-ink/70 pt-1.5 font-semibold"><span>Total</span><span className="leader" /><span className="tnum font-display text-[19px]">₹34,800</span></div>
                    </div>
                  </div>
                </div>

                <div className="mt-4 rounded-lg border border-rule bg-surface-2 px-3.5 py-3 text-[13px] leading-relaxed">
                  <div className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-ink-3">But the operator said on a voice note</div>
                  <div className="mt-1 flex flex-wrap items-baseline gap-x-2">
                    <span lang="te" className="font-telugu text-[15px] text-ink">“నాలుగు నెలలు ఉన్నా పర్లేదు… డిపాజిట్ మొత్తం ఇచ్చేస్తాం.”</span>
                  </div>
                  <div className="mt-1.5 text-ink-2">If the full refund is honoured, PG A costs <strong className="text-exit">₹32,000</strong> — cheaper by <strong className="text-exit">₹2,800</strong>.</div>
                </div>

                <div className="mt-4 flex items-center justify-between gap-3 border-t border-dashed border-rule-strong pt-3.5">
                  <div className="text-[13px] text-ink-2">The answer depends on one number.</div>
                  <div className="font-display text-[26px] font-semibold leading-none text-ink">₹2,800</div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* How it works */}
        <section id="how" className="border-b border-rule">
          <div className="mx-auto w-full max-w-6xl px-4 py-14 sm:px-6">
            <Eyebrow>How it works</Eyebrow>
            <h2 className="mt-3 max-w-2xl font-display text-[30px] font-semibold leading-tight sm:text-[36px]">
              Hear the promise. Inspect the clause. Find the number that changes your mind.
            </h2>
            <div className="mt-8 grid gap-4 md:grid-cols-3">
              {[
                {
                  icon: 'mic' as const,
                  step: '1',
                  title: 'Bring the evidence together',
                  body: 'Paste the listing, upload or record the operator’s voice note, and add a photo or PDF of the agreement. Each term is tied to its exact source — audio at the phrase, or the clause on the page.',
                },
                {
                  icon: 'scale' as const,
                  step: '2',
                  title: 'See what leaving early costs',
                  body: 'Upfront cash, deposit return, deductions and net stay cost are shown separately. Move your departure date and watch the recommendation change — including the month where a lock-in ends and the total drops.',
                },
                {
                  icon: 'question' as const,
                  step: '3',
                  title: 'Ask the one question that decides it',
                  body: 'CHECKOUT finds the unresolved term that flips the winner, drafts a precise question in the operator’s language, and shows exactly how their answer — or a revised written offer — changes the decision.',
                },
              ].map((s) => (
                <Card key={s.step} className="p-5">
                  <div className="flex items-center justify-between">
                    <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-ink text-paper">
                      <Icon name={s.icon} size={20} />
                    </span>
                    <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-ink-3">Step {s.step}</span>
                  </div>
                  <h3 className="mt-4 font-display text-xl font-semibold leading-snug">{s.title}</h3>
                  <p className="mt-2 text-[14.5px] leading-relaxed text-ink-2">{s.body}</p>
                </Card>
              ))}
            </div>
          </div>
        </section>

        {/* Trust */}
        <section className="border-b border-rule bg-surface/60">
          <div className="mx-auto grid w-full max-w-6xl gap-6 px-4 py-12 sm:px-6 md:grid-cols-2">
            <div>
              <Eyebrow>What it never does</Eyebrow>
              <ul className="mt-3 space-y-2.5 text-[15px] text-ink-2">
                <li className="flex gap-2.5"><Icon name="x" size={17} className="mt-0.5 shrink-0 text-stamp" /> It does not treat the latest message as the truth. Contradictions stay visible until you resolve them.</li>
                <li className="flex gap-2.5"><Icon name="x" size={17} className="mt-0.5 shrink-0 text-stamp" /> It does not treat a missing fee as zero. Unknown stays unknown until you confirm it.</li>
                <li className="flex gap-2.5"><Icon name="x" size={17} className="mt-0.5 shrink-0 text-stamp" /> It does not guess what happens before a lock-in if the terms are silent.</li>
                <li className="flex gap-2.5"><Icon name="x" size={17} className="mt-0.5 shrink-0 text-stamp" /> It is not legal advice and cannot guarantee that a deposit will be refunded.</li>
              </ul>
            </div>
            <div>
              <Eyebrow>What it does</Eyebrow>
              <ul className="mt-3 space-y-2.5 text-[15px] text-ink-2">
                <li className="flex gap-2.5"><Icon name="check" size={17} className="mt-0.5 shrink-0 text-exit" /> Keeps every calculation in plain, checkable arithmetic you can audit line by line.</li>
                <li className="flex gap-2.5"><Icon name="check" size={17} className="mt-0.5 shrink-0 text-exit" /> Keeps the original audio, page or text next to every number it uses.</li>
                <li className="flex gap-2.5"><Icon name="check" size={17} className="mt-0.5 shrink-0 text-exit" /> Uses Sarvam Saaras, Document AI, Sarvam 105B, Prism, Mayura and Bulbul for the parts that need language — and deterministic code for the money.</li>
                <li className="flex gap-2.5"><Icon name="check" size={17} className="mt-0.5 shrink-0 text-exit" /> Lets you correct any term, see the impact immediately, and delete everything in one tap.</li>
              </ul>
            </div>
          </div>
        </section>

        <footer className="mx-auto w-full max-w-6xl px-4 py-8 text-[13px] text-ink-3 sm:px-6">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <span className="font-display font-semibold text-ink">CHECKOUT</span> by Fynryx · Built for the Sarvam Year-End Hackathon 2026
            </div>
            <div className="font-mono text-[11px] uppercase tracking-[0.1em]">Sample data is synthetic · Know what it costs to leave</div>
          </div>
        </footer>
      </main>
    </div>
  );
}
