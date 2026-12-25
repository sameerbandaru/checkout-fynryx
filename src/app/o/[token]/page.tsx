'use client';

import React from 'react';
import { useParams } from 'next/navigation';
import { ApiError, apiFetch } from '@/lib/client/api';
import { Wordmark } from '@/components/SiteHeader';
import { Badge, Button, Card, Eyebrow, Icon, Spinner, Stamp, textareaClass } from '@/components/ui';
import { formatDateShort } from '@/lib/engine/dates';

interface OperatorViewData {
  offerName: string;
  stay: { checkIn: string; checkOut: string };
  stayText: string;
  questionLocal: string;
  questionEnglish: string;
  language: 'te-IN' | 'hi-IN' | 'en-IN';
  expiresAt: string;
  expired: boolean;
  answered: boolean;
  reply?: { text: string; receivedAt: string; kind: string };
  synthetic?: boolean;
}

function langFont(lang: string) {
  if (lang === 'te-IN') return 'font-telugu';
  if (lang === 'hi-IN') return 'font-devanagari';
  return '';
}

export default function OperatorPage() {
  const params = useParams<{ token: string }>();
  const token = params.token;
  const [view, setView] = React.useState<OperatorViewData | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);

  const [text, setText] = React.useState('');
  const [busy, setBusy] = React.useState<'text' | 'file' | 'sample' | null>(null);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [done, setDone] = React.useState<{ kind: string; revisionId: string | null } | null>(null);
  const [showForm, setShowForm] = React.useState(false);
  const [file, setFile] = React.useState<File | null>(null);
  const [listening, setListening] = React.useState(false);
  const [showEnglish, setShowEnglish] = React.useState(false);
  const audioRef = React.useRef<HTMLAudioElement | null>(null);
  const idemRef = React.useRef<Record<string, string>>({});

  const load = React.useCallback(() => {
    setLoading(true);
    apiFetch<OperatorViewData>(`/api/operator/${token}`)
      .then((v) => {
        setView(v);
        setError(null);
      })
      .catch((e) => setError(e instanceof ApiError ? e.message : 'This link could not be opened.'))
      .finally(() => setLoading(false));
  }, [token]);

  React.useEffect(() => {
    load();
  }, [load]);

  function idem(key: string): string {
    if (!idemRef.current[key]) idemRef.current[key] = (crypto.randomUUID?.() ?? String(Date.now()) + Math.random().toString(36).slice(2));
    return idemRef.current[key];
  }

  async function submitText(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy('text');
    setFormError(null);
    try {
      const fd = new FormData();
      fd.append('text', text.trim());
      fd.append('idempotencyKey', idem('text'));
      const res = await apiFetch<{ ok: boolean; kind: string; revisionId: string | null }>(`/api/operator/${token}`, { method: 'POST', body: fd });
      idemRef.current.text = '';
      setText('');
      setDone({ kind: res.kind, revisionId: res.revisionId });
      setShowForm(false);
      load();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Could not send your reply. Please try again.');
    } finally {
      setBusy(null);
    }
  }

  async function submitFile(e: React.FormEvent) {
    e.preventDefault();
    if (!file) {
      setFormError('Choose a photo or PDF of the revised written offer.');
      return;
    }
    setBusy('file');
    setFormError(null);
    try {
      const fd = new FormData();
      fd.append('file', file, file.name);
      fd.append('idempotencyKey', idem('file'));
      const res = await apiFetch<{ ok: boolean; kind: string; revisionId: string | null }>(`/api/operator/${token}`, { method: 'POST', body: fd });
      idemRef.current.file = '';
      setFile(null);
      setDone({ kind: res.kind, revisionId: res.revisionId });
      setShowForm(false);
      load();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Could not send the document. Please try again.');
    } finally {
      setBusy(null);
    }
  }

  async function sendSampleRevision() {
    setBusy('sample');
    setFormError(null);
    try {
      const res = await apiFetch<{ ok: boolean; kind: string; revisionId: string | null }>(`/api/operator/${token}/sample-revision`, { method: 'POST' });
      setDone({ kind: res.kind, revisionId: res.revisionId });
      setShowForm(false);
      load();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Could not send the sample offer.');
    } finally {
      setBusy(null);
    }
  }

  async function listen() {
    if (!view || listening) return;
    setListening(true);
    try {
      const res = await fetch(`/api/operator/${token}/audio`, { method: 'POST' });
      if (!res.ok) throw new Error('audio');
      const blob = await res.blob();
      audioRef.current?.pause();
      const audio = new Audio(URL.createObjectURL(blob));
      audioRef.current = audio;
      audio.onended = () => setListening(false);
      audio.onerror = () => setListening(false);
      await audio.play();
    } catch {
      setListening(false);
      setFormError('Spoken playback is unavailable right now.');
    }
  }

  return (
    <div className="min-h-full bg-paper">
      <header className="border-b border-rule bg-paper/90">
        <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-2 px-4 py-3 sm:px-6">
          <Wordmark />
          <Badge tone="carbon" icon="shield">PG operator view</Badge>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6 sm:py-10">
        {loading && !view ? (
          <div className="flex flex-col items-center py-20 text-ink-2">
            <Spinner size={24} />
            <p className="mt-3 text-[14px]">Opening the question…</p>
          </div>
        ) : error && !view ? (
          <Card className="p-6 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-rule bg-surface-2">
              <Icon name="lock" size={22} className="text-ink-2" />
            </div>
            <h1 className="mt-3 font-display text-[24px] font-semibold">This link isn’t valid</h1>
            <p className="mt-2 text-[14.5px] leading-relaxed text-ink-2">{error}</p>
            <p className="mt-1 text-[13px] text-ink-3">Ask the student to send you a new link.</p>
          </Card>
        ) : view ? (
          <>
            <Card className="overflow-hidden">
              <div className="border-b border-rule bg-surface-2/60 px-5 py-4 sm:px-7">
                <Eyebrow>A student asked about your PG</Eyebrow>
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  <h1 className="font-display text-[26px] font-semibold leading-tight sm:text-[30px]">{view.offerName}</h1>
                  {view.synthetic ? <Badge tone="amber">Synthetic sample</Badge> : null}
                  {view.expired ? <Stamp tone="amber" flat>Expired</Stamp> : view.answered ? <Stamp tone="exit" flat>Answered</Stamp> : <Stamp tone="amber" flat>Waiting for reply</Stamp>}
                </div>
                <p className="mt-1 font-mono text-[12px] text-ink-2">Stay asked about: {view.stayText}</p>
              </div>

              <div className="px-5 py-5 sm:px-7 sm:py-6">
                <div className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-ink-3">The question</div>
                <p lang={view.language === 'te-IN' ? 'te' : view.language === 'hi-IN' ? 'hi' : 'en'} className={`mt-2 text-[21px] font-medium leading-[1.65] text-ink sm:text-[24px] ${langFont(view.language)}`}>
                  {view.questionLocal}
                </p>
                {view.language !== 'en-IN' ? (
                  <div className="mt-3 border-t border-dashed border-rule pt-3">
                    <button type="button" onClick={() => setShowEnglish((v) => !v)} className="inline-flex items-center gap-1.5 text-[13px] font-medium text-carbon hover:text-carbon-2">
                      <Icon name={showEnglish ? 'chevron-down' : 'chevron-right'} size={14} />
                      {showEnglish ? 'Hide English version' : 'Show English version'}
                    </button>
                    {showEnglish ? <p className="mt-1.5 text-[14px] leading-relaxed text-ink-2">{view.questionEnglish}</p> : null}
                  </div>
                ) : null}
                <div className="mt-3">
                  <Button size="sm" variant="secondary" icon="speaker" onClick={listen} loading={listening}>
                    Listen to the question
                  </Button>
                </div>
              </div>
            </Card>

            {view.expired ? (
              <Card className="mt-5 border-amber/30 bg-amber-tint/60 p-5">
                <div className="flex items-start gap-2.5 text-[14.5px] leading-relaxed text-amber">
                  <Icon name="clock" size={18} className="mt-0.5 shrink-0" />
                  <div>
                    <strong>This link has expired.</strong> It was valid until {new Date(view.expiresAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}. Ask the student to send a new link if you still want to reply.
                  </div>
                </div>
              </Card>
            ) : (
              <>
                {done || view.answered ? (
                  <Card className={`mt-5 p-5 ${done ? 'border-exit/30 bg-exit-tint/50' : ''}`}>
                    <div className="flex items-start gap-2.5">
                      <Icon name="check" size={19} className="mt-0.5 shrink-0 text-exit" />
                      <div className="min-w-0 flex-1">
                        {done ? (
                          <>
                            <div className="font-display text-[19px] font-semibold leading-tight">Reply sent to the student</div>
                            <p className="mt-1 text-[13.5px] leading-relaxed text-ink-2">
                              {done.kind === 'revised_offer'
                                ? 'Your revised written offer was received. The student can now choose to use it as the comparison basis.'
                                : done.kind === 'specific_claim'
                                  ? 'Your reply was recorded as a specific claim. The student will see it as an additional scenario, not as a written term.'
                                  : done.kind === 'vague'
                                    ? 'Your reply was recorded, but it does not state a deduction amount — the student’s comparison is unchanged. A specific rupee figure or a revised written offer will help them decide.'
                                    : 'Your reply was recorded and the student can see it.'}
                            </p>
                          </>
                        ) : (
                          <>
                            <div className="font-display text-[19px] font-semibold leading-tight">You have already replied</div>
                            {view.reply ? (
                              <p className="mt-1 text-[13.5px] leading-relaxed text-ink-2">
                                “{view.reply.text}” — sent {new Date(view.reply.receivedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}.
                              </p>
                            ) : null}
                            <p className="mt-1 text-[13px] text-ink-3">You can send an updated reply below; the latest one is shown to the student.</p>
                          </>
                        )}
                        {!showForm ? (
                          <Button size="sm" variant="secondary" className="mt-3" onClick={() => { setShowForm(true); setDone(null); }}>
                            Send another reply
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  </Card>
                ) : null}

                {(!view.answered || showForm) && !view.expired ? (
                  <div className="mt-5 grid gap-5">
                    {/* Written reply */}
                    <Card className="p-5">
                      <form onSubmit={submitText} className="space-y-3">
                        <div>
                          <h2 className="font-display text-[20px] font-semibold leading-tight">Reply in writing</h2>
                          <p className="mt-1 text-[13.5px] leading-relaxed text-ink-2">
                            Type your answer in Telugu, Hindi or English. If you can, state the exact amount that will be deducted from the deposit — a vague reassurance will not change the student’s comparison.
                          </p>
                        </div>
                        <label className="block">
                          <span className="sr-only">Your reply</span>
                          <textarea
                            value={text}
                            onChange={(e) => setText(e.target.value)}
                            rows={4}
                            maxLength={4000}
                            placeholder="e.g. ₹2,500 will be deducted from the deposit if you leave on 1 May 2027 after giving notice."
                            className={textareaClass}
                          />
                        </label>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11.5px] text-ink-3">Only the student sees your reply.</span>
                          <Button type="submit" variant="primary" icon="arrow-right" loading={busy === 'text'} disabled={!text.trim() || busy !== null}>
                            Send reply
                          </Button>
                        </div>
                      </form>
                    </Card>

                    {/* Revised written offer */}
                    <Card className="p-5">
                      <form onSubmit={submitFile} className="space-y-3">
                        <div>
                          <h2 className="font-display text-[20px] font-semibold leading-tight">Send a revised written offer</h2>
                          <p className="mt-1 text-[13.5px] leading-relaxed text-ink-2">
                            A photo or PDF of a signed note that replaces the early-exit clause for this stay. The student can then choose to use it as the basis for their comparison. The original agreement stays on record.
                          </p>
                        </div>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,application/pdf,.pdf,.png,.jpg,.jpeg,.webp"
                          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                          className="block w-full cursor-pointer rounded-lg border border-rule-strong bg-white p-2 text-[13.5px] file:mr-3 file:rounded-md file:border-0 file:bg-ink file:px-3 file:py-1.5 file:text-[13px] file:font-medium file:text-paper"
                          aria-label="Revised written offer file"
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11.5px] text-ink-3">Photo (JPG/PNG) or PDF · up to 15 MB. It should state the stay dates and the amount.</span>
                          <Button type="submit" variant="secondary" icon="file-check" loading={busy === 'file'} disabled={!file || busy !== null}>
                            Send revised offer
                          </Button>
                        </div>
                      </form>
                      {view.synthetic ? (
                        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-amber/50 bg-amber-tint/50 px-3 py-2.5">
                          <span className="text-[12.5px] leading-snug text-amber">
                            <strong>Sample only:</strong> attach the synthetic revised offer (₹2,500 deduction, valid 1 Jan → 1 May 2027).
                          </span>
                          <Button size="sm" variant="stamp" icon="file-check" onClick={sendSampleRevision} loading={busy === 'sample'} disabled={busy !== null}>
                            Use sample revised offer
                          </Button>
                        </div>
                      ) : null}
                    </Card>
                  </div>
                ) : null}

                {formError ? (
                  <div className="mt-4 rounded-lg border border-stamp/30 bg-stamp-tint px-3.5 py-2.5 text-[13.5px] text-stamp-2" role="alert">
                    {formError}
                  </div>
                ) : null}
              </>
            )}

            <div className="mt-6 rounded-xl border border-rule bg-surface/70 px-4 py-3.5 text-[12px] leading-relaxed text-ink-3">
              <div className="flex items-start gap-2">
                <Icon name="shield" size={15} className="mt-0.5 shrink-0" />
                <div>
                  <strong className="text-ink-2">What you can see:</strong> only this question, your PG’s name and the student’s stay dates ({formatDateShort(view.stay.checkIn)} → {formatDateShort(view.stay.checkOut)}). You cannot see the student’s other offer, their documents or recordings. The link expires on {new Date(view.expiresAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}.
                </div>
              </div>
            </div>
          </>
        ) : null}
      </main>
    </div>
  );
}
