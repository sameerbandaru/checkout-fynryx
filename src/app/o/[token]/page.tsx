'use client';

import React from 'react';
import { useParams } from 'next/navigation';
import { ApiError, apiFetch } from '@/lib/client/api';
import { Wordmark } from '@/components/SiteHeader';
import { Badge, Button, Card, Eyebrow, Icon, Spinner, Stamp, textareaClass } from '@/components/ui';
import { formatDateShort } from '@/lib/engine/dates';
import { translate, type TKey, type UiLang } from '@/lib/i18n';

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
  const [busy, setBusy] = React.useState<'text' | 'file' | 'sample' | 'voice' | null>(null);
  const [voiceState, setVoiceState] = React.useState<'idle' | 'recording' | 'done'>('idle');
  const [voiceSeconds, setVoiceSeconds] = React.useState(0);
  const [voiceBlob, setVoiceBlob] = React.useState<Blob | null>(null);
  const [voiceUrl, setVoiceUrl] = React.useState<string | null>(null);
  const voiceRecRef = React.useRef<MediaRecorder | null>(null);
  const voiceChunksRef = React.useRef<Blob[]>([]);
  const voiceTimerRef = React.useRef<ReturnType<typeof setInterval> | null>(null);
  const voiceAutoRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [done, setDone] = React.useState<{ kind: string; revisionId: string | null } | null>(null);
  const [showForm, setShowForm] = React.useState(false);
  const [file, setFile] = React.useState<File | null>(null);
  const [listening, setListening] = React.useState(false);
  const [showEnglish, setShowEnglish] = React.useState(false);
  const audioRef = React.useRef<HTMLAudioElement | null>(null);
  const idemRef = React.useRef<Record<string, string>>({});
  // The operator page speaks the language the question was sent in.
  const uiLang: UiLang = view?.language === 'hi-IN' ? 'hi' : view?.language === 'en-IN' ? 'en' : 'te';
  const tr = (key: TKey, vars?: Record<string, string | number>) => translate(uiLang, key, vars);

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

  React.useEffect(() => {
    return () => {
      if (voiceTimerRef.current) clearInterval(voiceTimerRef.current);
      if (voiceAutoRef.current) clearTimeout(voiceAutoRef.current);
      try {
        voiceRecRef.current?.stream.getTracks().forEach((tr) => tr.stop());
      } catch {
        // ignore
      }
    };
  }, []);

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
      setFormError(err instanceof ApiError ? err.message : tr('operator.errorGeneric'));
    } finally {
      setBusy(null);
    }
  }

  async function submitFile(e: React.FormEvent) {
    e.preventDefault();
    if (!file) {
      setFormError(tr('operator.chooseDoc'));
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
      setFormError(err instanceof ApiError ? err.message : tr('operator.errorDoc'));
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
      setFormError(err instanceof ApiError ? err.message : tr('operator.errorSample'));
    } finally {
      setBusy(null);
    }
  }

  function clearVoiceTimers() {
    if (voiceTimerRef.current) clearInterval(voiceTimerRef.current);
    voiceTimerRef.current = null;
    if (voiceAutoRef.current) clearTimeout(voiceAutoRef.current);
    voiceAutoRef.current = null;
  }

  function resetVoice() {
    clearVoiceTimers();
    setVoiceState('idle');
    setVoiceBlob(null);
    setVoiceUrl(null);
    setVoiceSeconds(0);
  }

  async function startVoice() {
    setFormError(null);
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
        setFormError(tr('operator.voiceUnsupported'));
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';
      const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      voiceChunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) voiceChunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((tr) => tr.stop());
        const blob = new Blob(voiceChunksRef.current, { type: rec.mimeType || 'audio/webm' });
        setVoiceBlob(blob);
        setVoiceUrl(URL.createObjectURL(blob));
        setVoiceState('done');
      };
      voiceRecRef.current = rec;
      rec.start();
      setVoiceState('recording');
      setVoiceSeconds(0);
      voiceTimerRef.current = setInterval(() => setVoiceSeconds((s) => s + 1), 1000);
      // Dictate accepts clips up to 30 seconds; stop a little before the limit.
      voiceAutoRef.current = setTimeout(() => stopVoice(), 28_000);
    } catch {
      setFormError(tr('operator.voiceMicError'));
    }
  }

  function stopVoice() {
    clearVoiceTimers();
    try {
      voiceRecRef.current?.stop();
    } catch {
      // ignore
    }
  }

  async function sendVoice() {
    if (!voiceBlob) {
      setFormError(tr('operator.voiceEmpty'));
      return;
    }
    setBusy('voice');
    setFormError(null);
    try {
      const fd = new FormData();
      fd.append('audio', new File([voiceBlob], 'reply.webm', { type: voiceBlob.type || 'audio/webm' }));
      fd.append('idempotencyKey', idem('voice'));
      const res = await apiFetch<{ ok: boolean; kind: string; revisionId: string | null }>(`/api/operator/${token}`, { method: 'POST', body: fd });
      idemRef.current.voice = '';
      resetVoice();
      setDone({ kind: res.kind, revisionId: res.revisionId });
      setShowForm(false);
      load();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : tr('operator.voiceError'));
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
      setFormError(tr('operator.audioError'));
    }
  }

  return (
    <div className="min-h-full bg-paper">
      <header className="border-b border-rule bg-paper/90">
        <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-2 px-4 py-3 sm:px-6">
          <Wordmark />
          <Badge tone="carbon" icon="shield">{tr('operator.badge')}</Badge>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6 sm:py-10">
        {loading && !view ? (
          <div className="flex flex-col items-center py-20 text-ink-2">
            <Spinner size={24} />
            <p className="mt-3 text-[14px]">{tr('operator.loading')}</p>
          </div>
        ) : error && !view ? (
          <Card className="p-6 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-rule bg-surface-2">
              <Icon name="lock" size={22} className="text-ink-2" />
            </div>
            <h1 className="mt-3 font-display text-[24px] font-semibold">{tr('operator.invalidTitle')}</h1>
            <p className="mt-2 text-[14.5px] leading-relaxed text-ink-2">{error}</p>
            <p className="mt-1 text-[13px] text-ink-3">{tr('operator.invalidAsk')}</p>
          </Card>
        ) : view ? (
          <>
            <Card className="overflow-hidden">
              <div className="border-b border-rule bg-surface-2/60 px-5 py-4 sm:px-7">
                <Eyebrow>{tr('operator.eyebrow')}</Eyebrow>
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  <h1 className="font-display text-[26px] font-semibold leading-tight sm:text-[30px]">{view.offerName}</h1>
                  {view.synthetic ? <Badge tone="amber">{tr('verdict.synthetic')}</Badge> : null}
                  {view.expired ? <Stamp tone="amber" flat>{tr('operator.expired')}</Stamp> : view.answered ? <Stamp tone="exit" flat>{tr('operator.answered')}</Stamp> : <Stamp tone="amber" flat>{tr('operator.waiting')}</Stamp>}
                </div>
                <p className="mt-1 font-mono text-[12px] text-ink-2">{tr('operator.stayAsked', { stay: view.stayText })}</p>
              </div>

              <div className="px-5 py-5 sm:px-7 sm:py-6">
                <div className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-ink-3">{tr('operator.theQuestion')}</div>
                <p data-testid="operator-question" lang={view.language === 'te-IN' ? 'te' : view.language === 'hi-IN' ? 'hi' : 'en'} className={`mt-2 text-[21px] font-medium leading-[1.65] text-ink sm:text-[24px] ${langFont(view.language)}`}>
                  {view.questionLocal}
                </p>
                {view.language !== 'en-IN' ? (
                  <div className="mt-3 border-t border-dashed border-rule pt-3">
                    <button type="button" onClick={() => setShowEnglish((v) => !v)} className="inline-flex items-center gap-1.5 text-[13px] font-medium text-carbon hover:text-carbon-2">
                      <Icon name={showEnglish ? 'chevron-down' : 'chevron-right'} size={14} />
                      {showEnglish ? tr('operator.hideEnglish') : tr('operator.showEnglish')}
                    </button>
                    {showEnglish ? <p className="mt-1.5 text-[14px] leading-relaxed text-ink-2">{view.questionEnglish}</p> : null}
                  </div>
                ) : null}
                <div className="mt-3">
                  <Button size="sm" variant="secondary" icon="speaker" onClick={listen} loading={listening}>
                    {tr('operator.listen')}
                  </Button>
                </div>
              </div>
            </Card>

            {view.expired ? (
              <Card className="mt-5 border-amber/30 bg-amber-tint/60 p-5">
                <div className="flex items-start gap-2.5 text-[14.5px] leading-relaxed text-amber">
                  <Icon name="clock" size={18} className="mt-0.5 shrink-0" />
                  <div>
                    <strong>{tr('operator.expiredTitle')}</strong>
                    {tr('operator.expiredBody', { date: new Date(view.expiresAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) })}
                  </div>
                </div>
              </Card>
            ) : (
              <>
                {done || view.answered ? (
                  <Card data-testid="operator-sent" className={`mt-5 p-5 ${done ? 'border-exit/30 bg-exit-tint/50' : ''}`}>
                    <div className="flex items-start gap-2.5">
                      <Icon name="check" size={19} className="mt-0.5 shrink-0 text-exit" />
                      <div className="min-w-0 flex-1">
                        {done ? (
                          <>
                            <div className="font-display text-[19px] font-semibold leading-tight">{tr('operator.sentTitle')}</div>
                            <p className="mt-1 text-[13.5px] leading-relaxed text-ink-2">
                              {done.kind === 'revised_offer'
                                ? tr('operator.sentRevision')
                                : done.kind === 'specific_claim'
                                  ? tr('operator.sentClaim')
                                  : done.kind === 'vague'
                                    ? tr('operator.sentVague')
                                    : tr('operator.sentOther')}
                            </p>
                          </>
                        ) : (
                          <>
                            <div className="font-display text-[19px] font-semibold leading-tight">{tr('operator.alreadyTitle')}</div>
                            {view.reply ? (
                              <p className="mt-1 text-[13.5px] leading-relaxed text-ink-2">
                                {tr('operator.alreadyBody', { text: view.reply.text, date: new Date(view.reply.receivedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) })}
                              </p>
                            ) : null}
                            <p className="mt-1 text-[13px] text-ink-3">{tr('operator.alreadyNote')}</p>
                          </>
                        )}
                        {!showForm ? (
                          <Button size="sm" variant="secondary" className="mt-3" onClick={() => { setShowForm(true); setDone(null); }}>
                            {tr('operator.sendAnother')}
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
                          <h2 className="font-display text-[20px] font-semibold leading-tight">{tr('operator.replyTitle')}</h2>
                          <p className="mt-1 text-[13.5px] leading-relaxed text-ink-2">{tr('operator.replyBody')}</p>
                        </div>
                        <label className="block">
                          <span className="sr-only">{tr('operator.replyAria')}</span>
                          <textarea
                            data-testid="operator-reply"
                            value={text}
                            onChange={(e) => setText(e.target.value)}
                            rows={4}
                            maxLength={4000}
                            placeholder={tr('operator.replyPlaceholder')}
                            className={textareaClass}
                          />
                        </label>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11.5px] text-ink-3">{tr('operator.onlyStudent')}</span>
                          <Button data-testid="operator-send-reply" type="submit" variant="primary" icon="arrow-right" loading={busy === 'text'} disabled={!text.trim() || busy !== null}>
                            {tr('operator.sendReply')}
                          </Button>
                        </div>
                      </form>
                    </Card>

                    {/* Voice reply */}
                    <Card className="p-5">
                      <div className="space-y-3">
                        <div>
                          <h2 className="font-display text-[20px] font-semibold leading-tight">{tr('operator.voiceTitle')}</h2>
                          <p className="mt-1 text-[13.5px] leading-relaxed text-ink-2">{tr('operator.voiceBody')}</p>
                        </div>
                        {voiceState === 'idle' ? (
                          <Button data-testid="operator-voice-start" type="button" variant="stamp" icon="record" onClick={startVoice} disabled={busy !== null}>
                            {tr('operator.voiceStart')}
                          </Button>
                        ) : null}
                        {voiceState === 'recording' ? (
                          <div className="flex flex-wrap items-center gap-3">
                            <span className="inline-flex items-center gap-2 font-mono text-[18px] font-semibold text-stamp">
                              <span className="h-2.5 w-2.5 rounded-full bg-stamp animate-pulse-dot" />
                              {String(Math.floor(voiceSeconds / 60)).padStart(2, '0')}:{String(voiceSeconds % 60).padStart(2, '0')}
                            </span>
                            <Button data-testid="operator-voice-stop" type="button" variant="primary" icon="stop" onClick={stopVoice}>
                              {tr('operator.voiceStop')}
                            </Button>
                          </div>
                        ) : null}
                        {voiceState === 'done' && voiceUrl ? (
                          <div className="space-y-2">
                            <div className="flex items-center gap-2 text-[13.5px] text-exit-2">
                              <Icon name="check" size={16} /> {tr('operator.voiceRecorded', { s: voiceSeconds })}
                            </div>
                            <audio controls src={voiceUrl} className="w-full" />
                            <div className="flex flex-wrap gap-2">
                              <Button data-testid="operator-voice-send" type="button" variant="primary" icon="arrow-right" loading={busy === 'voice'} disabled={busy !== null} onClick={sendVoice}>
                                {busy === 'voice' ? tr('operator.voiceSending') : tr('operator.voiceSend')}
                              </Button>
                              <Button type="button" variant="ghost" size="sm" icon="rotate" onClick={resetVoice} disabled={busy !== null}>
                                {tr('operator.voiceAgain')}
                              </Button>
                            </div>
                          </div>
                        ) : null}
                      </div>
                    </Card>

                    {/* Revised written offer */}
                    <Card className="p-5">
                      <form onSubmit={submitFile} className="space-y-3">
                        <div>
                          <h2 className="font-display text-[20px] font-semibold leading-tight">{tr('operator.revisionTitle')}</h2>
                          <p className="mt-1 text-[13.5px] leading-relaxed text-ink-2">{tr('operator.revisionBody')}</p>
                        </div>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,application/pdf,.pdf,.png,.jpg,.jpeg,.webp"
                          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                          className="block w-full cursor-pointer rounded-lg border border-rule-strong bg-white p-2 text-[13.5px] file:mr-3 file:rounded-md file:border-0 file:bg-ink file:px-3 file:py-1.5 file:text-[13px] file:font-medium file:text-paper"
                          aria-label={tr('operator.revisedOfferAria')}
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11.5px] text-ink-3">{tr('operator.revisionHint')}</span>
                          <Button type="submit" variant="secondary" icon="file-check" loading={busy === 'file'} disabled={!file || busy !== null}>
                            {tr('operator.sendRevision')}
                          </Button>
                        </div>
                      </form>
                      {view.synthetic ? (
                        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-amber/50 bg-amber-tint/50 px-3 py-2.5">
                          <span className="text-[12.5px] leading-snug text-amber">{tr('operator.sampleOnly')}</span>
                          <Button data-testid="operator-sample-revision" size="sm" variant="stamp" icon="file-check" onClick={sendSampleRevision} loading={busy === 'sample'} disabled={busy !== null}>
                            {tr('operator.sampleBtn')}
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
                  <strong className="text-ink-2">{tr('operator.scopeNote')}</strong>
                  {tr('operator.scopeBody', {
                    from: formatDateShort(view.stay.checkIn),
                    to: formatDateShort(view.stay.checkOut),
                    date: new Date(view.expiresAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }),
                  })}
                </div>
              </div>
            </div>
          </>
        ) : null}
      </main>
    </div>
  );
}
