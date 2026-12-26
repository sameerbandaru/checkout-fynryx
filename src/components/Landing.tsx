'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { SiteHeader } from './SiteHeader';
import { Button, Card, Eyebrow, Field, Icon, Select, Stamp, inputClass } from './ui';
import { ApiError, apiFetch, jsonBody } from '@/lib/client/api';
import { useI18n, type UiLang } from '@/lib/i18n';
import { VoiceStayInput } from './VoiceStayInput';

export function Landing() {
  const router = useRouter();
  const { t, lang, setLang } = useI18n();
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

  const stages = [t('landing.stage1'), t('landing.stage2'), t('landing.stage3'), t('landing.stage4')];

  React.useEffect(() => {
    if (!loadingSample) return;
    setStage(0);
    const timer = setInterval(() => setStage((s) => Math.min(s + 1, stages.length - 1)), 2600);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  const steps = [
    { icon: 'mic' as const, n: 1, title: t('landing.how.s1t'), body: t('landing.how.s1b') },
    { icon: 'scale' as const, n: 2, title: t('landing.how.s2t'), body: t('landing.how.s2b') },
    { icon: 'question' as const, n: 3, title: t('landing.how.s3t'), body: t('landing.how.s3b') },
  ];
  const never = [t('landing.never.1'), t('landing.never.2'), t('landing.never.3'), t('landing.never.4')];
  const does = [t('landing.does.1'), t('landing.does.2'), t('landing.does.3'), t('landing.does.4')];

  return (
    <div className="min-h-full">
      <SiteHeader
        right={
          <>
            <a href="#how" className="hidden rounded-lg px-3 py-2 text-sm text-ink-2 hover:text-ink sm:inline-flex">
              {t('site.howItWorks')}
            </a>
            <label className="relative inline-flex items-center">
              <span className="sr-only">{t('ws.langLabel')}</span>
              <Icon name="speaker" size={14} className="pointer-events-none absolute left-2 text-ink-2" />
              <Select
                value={lang}
                onChange={(e) => setLang(e.target.value as UiLang)}
                className="!h-9 !w-[92px] !pl-7 !pr-5 !text-[12px] sm:!w-auto sm:!pr-7 sm:!text-[12.5px]"
                aria-label={t('ws.langLabel')}
              >
                <option value="te">తెలుగు</option>
                <option value="hi">हिंदी</option>
                <option value="en">English</option>
              </Select>
            </label>
            <Button variant="secondary" size="sm" onClick={openSample} loading={loadingSample}>
              {t('site.openSample')}
            </Button>
          </>
        }
      />

      <main>
        {/* Hero */}
        <section className="paper-grain border-b border-rule">
          <div className="mx-auto grid w-full max-w-6xl gap-10 px-4 pb-14 pt-10 sm:px-6 sm:pt-16 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:gap-14 lg:pb-20">
            <div>
              <Eyebrow>{t('landing.eyebrow')}</Eyebrow>
              <h1 className="mt-4 font-display text-[38px] font-semibold leading-[1.08] tracking-[-0.01em] sm:text-[50px] lg:text-[56px]" style={{ fontWeight: 600 }}>
                {t('landing.h1a')} <span className="ink-underline">{t('landing.h1b')}</span> {t('landing.h1c')}
              </h1>
              <p className="mt-5 max-w-xl text-[17px] leading-relaxed text-ink-2">{t('landing.sub')}</p>

              <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
                <Button variant="primary" size="lg" onClick={openSample} loading={loadingSample} iconRight={loadingSample ? undefined : 'arrow-right'} className="w-full sm:w-auto">
                  {loadingSample ? t('landing.ctaSampleLoading') : t('landing.ctaSample')}
                </Button>
                <Button variant="secondary" size="lg" onClick={() => setShowStart((v) => !v)} className="w-full sm:w-auto" aria-expanded={showStart}>
                  {t('landing.ctaStart')}
                </Button>
              </div>
              {loadingSample ? (
                <div className="mt-4 flex items-center gap-2 text-sm text-ink-2" role="status">
                  <span className="h-2 w-2 rounded-full bg-exit animate-pulse-dot" />
                  {stages[stage]}
                </div>
              ) : null}
              {error ? (
                <div className="mt-4 rounded-lg border border-stamp/30 bg-stamp-tint px-3 py-2.5 text-sm text-stamp-2" role="alert">
                  {error}
                </div>
              ) : null}
              <p className="mt-4 font-mono text-[11px] uppercase tracking-[0.1em] text-ink-3">{t('landing.trustLine')}</p>

              {showStart ? (
                <form onSubmit={startOwn} className="mt-6 rounded-xl border border-rule bg-surface p-4 shadow-slip sm:p-5 animate-rise">
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="font-display text-lg font-semibold">{t('landing.stayTitle')}</h2>
                    <span className="text-xs text-ink-3">{t('landing.stayHint')}</span>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label={t('landing.checkIn')} htmlFor="ci">
                      <input id="ci" type="date" required value={checkIn} onChange={(e) => setCheckIn(e.target.value)} className={inputClass} />
                    </Field>
                    <Field label={t('landing.checkOut')} htmlFor="co">
                      <input id="co" type="date" required value={checkOut} onChange={(e) => setCheckOut(e.target.value)} className={inputClass} />
                    </Field>
                    <VoiceStayInput
                      className="sm:col-span-2"
                      onParsed={(p) => {
                        setCheckIn(p.checkIn);
                        setCheckOut(p.checkOut);
                        if (p.city) setCity(p.city);
                      }}
                    />
                    <Field label={t('landing.pgAName')} htmlFor="na">
                      <input id="na" placeholder={t('landing.ph.pgA')} value={nameA} onChange={(e) => setNameA(e.target.value)} className={inputClass} maxLength={60} />
                    </Field>
                    <Field label={t('landing.pgBName')} htmlFor="nb">
                      <input id="nb" placeholder={t('landing.ph.pgB')} value={nameB} onChange={(e) => setNameB(e.target.value)} className={inputClass} maxLength={60} />
                    </Field>
                    <Field label={t('landing.cityOptional')} htmlFor="city" className="sm:col-span-2">
                      <input id="city" placeholder={t('landing.ph.city')} value={city} onChange={(e) => setCity(e.target.value)} className={inputClass} maxLength={60} />
                    </Field>
                  </div>
                  {startError ? <div className="mt-3 rounded-lg border border-stamp/30 bg-stamp-tint px-3 py-2 text-sm text-stamp-2" role="alert">{startError}</div> : null}
                  <div className="mt-4 flex flex-wrap items-center gap-3">
                    <Button type="submit" variant="primary" loading={starting} iconRight={starting ? undefined : 'arrow-right'}>
                      {t('landing.startComparison')}
                    </Button>
                    <span className="text-xs text-ink-3">{t('landing.nextHint')}</span>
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
                    <div className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-ink-3">{t('landing.slip.eyebrow')}</div>
                    <div className="mt-1 font-mono text-[13px] font-medium text-ink">{t('landing.slip.dates')}</div>
                  </div>
                  <Stamp tone="stamp" className="animate-stamp mt-0.5">{t('landing.slip.noWinner')}</Stamp>
                </div>

                <div className="grid grid-cols-2 gap-5 pt-4">
                  <div>
                    <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-carbon">PG A · Sai Krupa</div>
                    <div className="mt-2 space-y-1.5 text-[13px]">
                      <div className="flex items-baseline"><span>{t('landing.slip.rentA')}</span><span className="leader" /><span className="tnum">₹32,000</span></div>
                      <div className="flex items-baseline text-stamp"><span>{t('landing.slip.forfeited')}</span><span className="leader" /><span className="tnum">₹10,000</span></div>
                      <div className="flex items-baseline border-t border-ink/70 pt-1.5 font-semibold"><span>{t('landing.slip.total')}</span><span className="leader" /><span className="tnum font-display text-[19px]">₹42,000</span></div>
                    </div>
                  </div>
                  <div>
                    <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[#b4551f]">PG B · Lakeview</div>
                    <div className="mt-2 space-y-1.5 text-[13px]">
                      <div className="flex items-baseline"><span>{t('landing.slip.rentB')}</span><span className="leader" /><span className="tnum">₹34,800</span></div>
                      <div className="flex items-baseline text-ink-3"><span>{t('landing.slip.refunded')}</span><span className="leader" /><span className="tnum">₹0</span></div>
                      <div className="flex items-baseline border-t border-ink/70 pt-1.5 font-semibold"><span>{t('landing.slip.total')}</span><span className="leader" /><span className="tnum font-display text-[19px]">₹34,800</span></div>
                    </div>
                  </div>
                </div>

                <div className="mt-4 rounded-lg border border-rule bg-surface-2 px-3.5 py-3 text-[13px] leading-relaxed">
                  <div className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-ink-3">{t('landing.slip.butNote')}</div>
                  <div className="mt-1 flex flex-wrap items-baseline gap-x-2">
                    <span lang="te" className="font-telugu text-[15px] text-ink">“నాలుగు నెలలు ఉన్నా పర్లేదు… డిపాజిట్ మొత్తం ఇచ్చేస్తాం.”</span>
                  </div>
                  <div className="mt-1.5 text-ink-2">{t('landing.slip.ifHonoured')}</div>
                </div>

                <div className="mt-4 flex items-center justify-between gap-3 border-t border-dashed border-rule-strong pt-3.5">
                  <div className="text-[13px] text-ink-2">{t('landing.slip.depends')}</div>
                  <div className="font-display text-[26px] font-semibold leading-none text-ink">₹2,800</div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* How it works */}
        <section id="how" className="border-b border-rule">
          <div className="mx-auto w-full max-w-6xl px-4 py-14 sm:px-6">
            <Eyebrow>{t('landing.how.eyebrow')}</Eyebrow>
            <h2 className="mt-3 max-w-2xl font-display text-[30px] font-semibold leading-tight sm:text-[36px]">{t('landing.how.title')}</h2>
            <div className="mt-8 grid gap-4 md:grid-cols-3">
              {steps.map((s) => (
                <Card key={s.n} className="p-5">
                  <div className="flex items-center justify-between">
                    <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-ink text-paper">
                      <Icon name={s.icon} size={20} />
                    </span>
                    <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-ink-3">{t('landing.how.step', { n: s.n })}</span>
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
              <Eyebrow>{t('landing.never.title')}</Eyebrow>
              <ul className="mt-3 space-y-2.5 text-[15px] text-ink-2">
                {never.map((line) => (
                  <li key={line} className="flex gap-2.5"><Icon name="x" size={17} className="mt-0.5 shrink-0 text-stamp" /> {line}</li>
                ))}
              </ul>
            </div>
            <div>
              <Eyebrow>{t('landing.does.title')}</Eyebrow>
              <ul className="mt-3 space-y-2.5 text-[15px] text-ink-2">
                {does.map((line) => (
                  <li key={line} className="flex gap-2.5"><Icon name="check" size={17} className="mt-0.5 shrink-0 text-exit" /> {line}</li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <footer className="mx-auto w-full max-w-6xl px-4 py-8 text-[13px] text-ink-3 sm:px-6">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>{t('landing.footerLeft')}</div>
            <div className="font-mono text-[11px] uppercase tracking-[0.1em]">{t('landing.footerRight')}</div>
          </div>
        </footer>
      </main>
    </div>
  );
}
