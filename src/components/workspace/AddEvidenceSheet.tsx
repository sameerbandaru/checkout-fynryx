'use client';

import React from 'react';
import type { OfferId } from '@/lib/engine/types';
import type { SessionViewData } from '@/lib/client/types';
import { ApiError, apiFetch, jsonBody } from '@/lib/client/api';
import { BLUR_WARN_THRESHOLD, sharpnessScore } from '@/lib/client/imageQuality';
import { useI18n } from '@/lib/i18n';
import type { TKey } from '@/lib/i18n';
import { Button, Field, Icon, Select, Sheet, inputClass, textareaClass } from '../ui';

type Tab = 'listing' | 'voice' | 'doc' | 'record' | 'manual';

const TABS: { id: Tab; key: TKey; icon: 'text' | 'mic' | 'photo' | 'record' | 'edit' }[] = [
  { id: 'listing', key: 'add.tab.listing', icon: 'text' },
  { id: 'voice', key: 'add.tab.voice', icon: 'mic' },
  { id: 'doc', key: 'add.tab.doc', icon: 'photo' },
  { id: 'record', key: 'add.tab.record', icon: 'record' },
  { id: 'manual', key: 'add.tab.manual', icon: 'edit' },
];

export function AddEvidenceSheet({
  view,
  open,
  initialOfferId,
  initialTab = 'listing',
  onClose,
  onUpdated,
  onToast,
}: {
  view: SessionViewData;
  open: boolean;
  initialOfferId: OfferId;
  initialTab?: Tab;
  onClose: () => void;
  onUpdated: (v: SessionViewData) => void;
  onToast: (text: string, tone?: 'info' | 'error' | 'success') => void;
}) {
  const { t } = useI18n();
  const { session } = view;
  const [offerId, setOfferId] = React.useState<OfferId>(initialOfferId);
  const [tab, setTab] = React.useState<Tab>('listing');
  const [busy, setBusy] = React.useState(false);
  const [stage, setStage] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);

  // listing
  const [text, setText] = React.useState('');
  const [title, setTitle] = React.useState('');
  const [language, setLanguage] = React.useState('auto');
  // files
  const [file, setFile] = React.useState<File | null>(null);
  const [docQuality, setDocQuality] = React.useState<{ score: number; blurry: boolean } | null>(null);
  const [voiceLang, setVoiceLang] = React.useState('te-IN');
  // recording
  const [recState, setRecState] = React.useState<'idle' | 'recording' | 'done'>('idle');
  const [recSeconds, setRecSeconds] = React.useState(0);
  const [recBlob, setRecBlob] = React.useState<Blob | null>(null);
  const [recUrl, setRecUrl] = React.useState<string | null>(null);
  const [recError, setRecError] = React.useState<string | null>(null);
  const recorderRef = React.useRef<MediaRecorder | null>(null);
  const chunksRef = React.useRef<Blob[]>([]);
  const timerRef = React.useRef<ReturnType<typeof setInterval> | null>(null);
  // manual
  const [mRent, setMRent] = React.useState('');
  const [mDeposit, setMDeposit] = React.useState('');
  const [mMonths, setMMonths] = React.useState('');
  const [mRule, setMRule] = React.useState('none');
  const [mRuleMonths, setMRuleMonths] = React.useState('6');
  const [mRuleAmount, setMRuleAmount] = React.useState('');
  const [mNoFees, setMNoFees] = React.useState(true);

  React.useEffect(() => {
    if (open) {
      setOfferId(initialOfferId);
      setTab(initialTab);
      setError(null);
      setBusy(false);
      setStage('');
    }
  }, [open, initialOfferId, initialTab]);

  React.useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      recorderRef.current?.stream.getTracks().forEach((t) => t.stop());
    };
  }, []);

  function resetInputs() {
    setText('');
    setTitle('');
    setFile(null);
    setDocQuality(null);
    setRecBlob(null);
    setRecUrl(null);
    setRecState('idle');
    setRecSeconds(0);
    setMRent('');
    setMDeposit('');
    setMMonths('');
    setMRule('none');
    setMRuleMonths('6');
    setMRuleAmount('');
    setMNoFees(true);
  }

  async function upload(kind: 'voice' | 'document' | 'text', form: FormData) {
    setBusy(true);
    setError(null);
    setStage(kind === 'voice' ? t('add.stage.voice') : kind === 'document' ? t('add.stage.doc') : t('add.stage.text'));
    try {
      const res = await apiFetch<{ result: { warnings?: string[]; claimsAdded: number; processingMode: string }; view: SessionViewData | null }>(`/api/sessions/${session.id}/evidence`, {
        method: 'POST',
        body: form,
      });
      if (res.view) onUpdated(res.view);
      const warns = res.result.warnings ?? [];
      onToast(
        t('add.toast.added', {
          kind: kind === 'voice' ? t('add.toast.kindVoice') : kind === 'document' ? t('add.toast.kindDoc') : t('add.toast.kindListing'),
          n: res.result.claimsAdded,
          mode: res.result.processingMode === 'cached' ? t('add.toast.cached') : '',
          warn: warns.length ? ' ' + warns[0] : '',
        }),
        'success',
      );
      resetInputs();
      onClose();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t('add.errorGeneric'));
    } finally {
      setBusy(false);
      setStage('');
    }
  }

  async function submitListing(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) {
      setError(t('add.errorListing'));
      return;
    }
    const form = new FormData();
    form.append('offerId', offerId);
    form.append('kind', 'text');
    form.append('text', text);
    form.append('title', title || 'Listing text');
    if (language !== 'auto') form.append('language', language);
    await upload('text', form);
  }

  async function submitVoice(e: React.FormEvent) {
    e.preventDefault();
    const f = tab === 'record' ? (recBlob ? new File([recBlob], 'voice-note.webm', { type: recBlob.type || 'audio/webm' }) : null) : file;
    if (!f) {
      setError(tab === 'record' ? t('add.rec.chooseFirst') : t('add.errorVoice'));
      return;
    }
    const form = new FormData();
    form.append('offerId', offerId);
    form.append('kind', 'voice');
    form.append('file', f, f.name);
    form.append('language', voiceLang);
    form.append('title', title || (tab === 'record' ? 'Recorded voice note' : f.name));
    await upload('voice', form);
  }

  async function submitDoc(e: React.FormEvent) {
    e.preventDefault();
    if (!file) {
      setError(t('add.errorDoc'));
      return;
    }
    const form = new FormData();
    form.append('offerId', offerId);
    form.append('kind', 'document');
    form.append('file', file, file.name);
    form.append('title', title || file.name);
    form.append('language', 'en-IN');
    if (docQuality?.blurry) form.append('qualityNote', `Photo looks blurry (sharpness ${Math.round(docQuality.score)}). Check the extracted amounts against the original.`);
    await upload('document', form);
  }

  async function startRecording() {
    setRecError(null);
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
        setRecError(t('add.rec.unsupported'));
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '';
      const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      chunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || 'audio/webm' });
        setRecBlob(blob);
        setRecUrl(URL.createObjectURL(blob));
        setRecState('done');
        stream.getTracks().forEach((t) => t.stop());
      };
      recorderRef.current = rec;
      rec.start();
      setRecState('recording');
      setRecSeconds(0);
      timerRef.current = setInterval(() => setRecSeconds((s) => s + 1), 1000);
    } catch {
      setRecError(t('add.rec.micError'));
    }
  }

  function stopRecording() {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
    recorderRef.current?.stop();
  }

  async function submitManual(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setStage(t('add.manual.saving'));
    try {
      let latest: SessionViewData | null = null;
      const post = async (payload: Record<string, unknown>) => {
        latest = await apiFetch<SessionViewData>(`/api/sessions/${session.id}/claims`, { method: 'POST', ...jsonBody(payload) });
      };
      if (mRent.trim()) await post({ action: 'correct', offerId, term: 'rent', amountRupees: mRent, note: 'Entered manually' });
      if (mDeposit.trim()) await post({ action: 'correct', offerId, term: 'deposit', amountRupees: mDeposit, note: 'Entered manually' });
      if (mMonths.trim()) await post({ action: 'correct', offerId, term: 'minimum_stay', months: Number(mMonths), note: 'Entered manually' });
      if (mRule !== 'none' || mRuleAmount.trim() || mRuleMonths.trim()) {
        await post({ action: 'correct', offerId, term: 'early_exit_deduction', ruleKind: mRule, months: Number(mRuleMonths), amountRupees: mRuleAmount || '0', note: 'Entered manually' });
      }
      if (mNoFees) await post({ action: 'assume-no-other-fees', offerId, term: 'other_fees' });
      if (latest) {
        onUpdated(latest);
        onToast(t('add.manual.saved'), 'success');
        resetInputs();
        onClose();
      } else {
        setError(t('add.manual.atLeastOne'));
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('add.manual.saveError'));
    } finally {
      setBusy(false);
      setStage('');
    }
  }

  const offerName = session.offers[offerId].name;

  return (
    <Sheet
      open={open}
      onClose={() => {
        if (recState === 'recording') stopRecording();
        onClose();
      }}
      width="max-w-2xl"
      title={
        <div>
          <div className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-ink-3">{t('add.eyebrow')}</div>
          <div className="font-display text-[22px] font-semibold leading-tight">{t('add.title', { name: offerName })}</div>
        </div>
      }
    >
      {/* Offer selector */}
      <div className="mb-4 flex items-center gap-2">
        <span className="text-[13px] text-ink-2">{t('add.belongsTo')}</span>
        <div className="inline-flex rounded-lg border border-rule bg-surface-2 p-0.5">
          {(['A', 'B'] as const).map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => setOfferId(id)}
              className={`rounded-md px-3 py-1.5 text-[13px] transition-colors ${offerId === id ? 'bg-white font-medium text-ink shadow-sm' : 'text-ink-2 hover:text-ink'}`}
            >
              PG {id} · {session.offers[id].name}
            </button>
          ))}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 overflow-x-auto no-scrollbar border-b border-rule pb-2" role="tablist" aria-label={t('add.eyebrow')}>
        {TABS.map((tabItem) => (
          <button
            key={tabItem.id}
            type="button"
            role="tab"
            aria-selected={tab === tabItem.id}
            onClick={() => {
              setTab(tabItem.id);
              setError(null);
            }}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-[13px] font-medium transition-colors ${tab === tabItem.id ? 'bg-ink text-paper' : 'text-ink-2 hover:bg-surface-2 hover:text-ink'}`}
          >
            <Icon name={tabItem.icon} size={15} />
            {t(tabItem.key)}
          </button>
        ))}
      </div>

      <div className="mt-4">
        {tab === 'listing' ? (
          <form onSubmit={submitListing} className="space-y-3">
            <Field label={t('add.listing.label')} hint={t('add.listing.hint')} htmlFor="listing-text">
              <textarea id="listing-text" value={text} onChange={(e) => setText(e.target.value)} rows={7} className={textareaClass} placeholder={t('add.listing.placeholder')} maxLength={20000} />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t('add.listing.titleLabel')} htmlFor="listing-title">
                <input id="listing-title" value={title} onChange={(e) => setTitle(e.target.value)} className={inputClass} placeholder={t('add.listing.titlePlaceholder')} maxLength={80} />
              </Field>
              <Field label={t('add.language')} htmlFor="listing-lang">
                <Select id="listing-lang" value={language} onChange={(e) => setLanguage(e.target.value)}>
                  <option value="auto">{t('add.langAuto')}</option>
                  <option value="en-IN">{t('add.langEn')}</option>
                  <option value="te-IN">{t('add.langTe')}</option>
                  <option value="hi-IN">{t('add.langHi')}</option>
                </Select>
              </Field>
            </div>
            <PrivacyNote text={t('add.listing.privacy')} />
            <Button type="submit" variant="primary" icon="sparkle" loading={busy}>
              {busy ? stage : t('add.readListing')}
            </Button>
          </form>
        ) : null}

        {tab === 'voice' ? (
          <form onSubmit={submitVoice} className="space-y-3">
            <Field label={t('add.voice.label')} hint={t('add.voice.hint')} htmlFor="voice-file">
              <input
                id="voice-file"
                type="file"
                accept="audio/*,.wav,.mp3,.m4a,.webm,.ogg,.flac"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                className="block w-full cursor-pointer rounded-lg border border-rule-strong bg-white p-2 text-[13.5px] file:mr-3 file:rounded-md file:border-0 file:bg-ink file:px-3 file:py-1.5 file:text-[13px] file:font-medium file:text-paper"
              />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t('add.voice.spoken')} htmlFor="voice-lang">
                <Select id="voice-lang" value={voiceLang} onChange={(e) => setVoiceLang(e.target.value)}>
                  <option value="te-IN">{t('add.voice.langTe')}</option>
                  <option value="hi-IN">{t('add.voice.langHi')}</option>
                  <option value="en-IN">{t('add.langEn')}</option>
                </Select>
              </Field>
              <Field label={t('add.listing.titleLabel')} htmlFor="voice-title">
                <input id="voice-title" value={title} onChange={(e) => setTitle(e.target.value)} className={inputClass} placeholder={t('add.voice.titlePlaceholder')} maxLength={80} />
              </Field>
            </div>
            <PrivacyNote text={t('add.voice.privacy')} />
            <Button type="submit" variant="primary" icon="sparkle" loading={busy}>
              {busy ? stage : t('add.voice.submit')}
            </Button>
          </form>
        ) : null}

        {tab === 'doc' ? (
          <form onSubmit={submitDoc} className="space-y-3">
            <Field label={t('add.doc.label')} hint={t('add.doc.hint')} htmlFor="doc-file">
              <input
                id="doc-file"
                type="file"
                accept="image/png,image/jpeg,image/webp,application/pdf,.pdf,.png,.jpg,.jpeg,.webp"
                onChange={async (e) => {
                  const f = e.target.files?.[0] ?? null;
                  setFile(f);
                  setDocQuality(null);
                  if (f) {
                    const score = await sharpnessScore(f);
                    if (score !== null) setDocQuality({ score, blurry: score < BLUR_WARN_THRESHOLD });
                  }
                }}
                className="block w-full cursor-pointer rounded-lg border border-rule-strong bg-white p-2 text-[13.5px] file:mr-3 file:rounded-md file:border-0 file:bg-ink file:px-3 file:py-1.5 file:text-[13px] file:font-medium file:text-paper"
              />
            </Field>
            {docQuality?.blurry ? (
              <div className="flex items-start gap-2 rounded-lg border border-amber/40 bg-amber-tint/70 px-3 py-2.5 text-[13px] leading-relaxed text-amber" role="alert">
                <Icon name="alert" size={16} className="mt-0.5 shrink-0" />
                <span>
                  <strong>{t('add.doc.blurryTitle')}</strong>{t('add.doc.blurryBody')}
                </span>
              </div>
            ) : null}
            <Field label={t('add.listing.titleLabel')} htmlFor="doc-title">
              <input id="doc-title" value={title} onChange={(e) => setTitle(e.target.value)} className={inputClass} placeholder={t('add.doc.titlePlaceholder')} maxLength={80} />
            </Field>
            <PrivacyNote text={t('add.doc.privacy')} />
            <Button type="submit" variant="primary" icon="sparkle" loading={busy}>
              {busy ? stage : t('add.doc.submit')}
            </Button>
          </form>
        ) : null}

        {tab === 'record' ? (
          <form onSubmit={submitVoice} className="space-y-3">
            <div className="rounded-xl border border-rule bg-white p-4">
              {recState === 'idle' ? (
                <div className="flex flex-col items-center gap-2 py-4 text-center">
                  <span className="flex h-14 w-14 items-center justify-center rounded-full border-2 border-stamp/40 bg-stamp-tint text-stamp">
                    <Icon name="mic" size={26} />
                  </span>
                  <p className="mt-1 text-[14px] text-ink-2">{t('add.rec.prompt')}</p>
                  <Button type="button" variant="stamp" icon="record" onClick={startRecording} className="mt-1">
                    {t('add.rec.start')}
                  </Button>
                </div>
              ) : null}
              {recState === 'recording' ? (
                <div className="flex flex-col items-center gap-2 py-4 text-center">
                  <span className="flex items-center gap-2 font-mono text-[22px] font-semibold text-stamp">
                    <span className="h-2.5 w-2.5 rounded-full bg-stamp animate-pulse-dot" />
                    {String(Math.floor(recSeconds / 60)).padStart(2, '0')}:{String(recSeconds % 60).padStart(2, '0')}
                  </span>
                  <p className="text-[13px] text-ink-2">{t('add.rec.recording')}</p>
                  <Button type="button" variant="primary" icon="stop" onClick={stopRecording} className="mt-1">
                    {t('add.rec.stop')}
                  </Button>
                </div>
              ) : null}
              {recState === 'done' && recUrl ? (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-[13.5px] text-exit-2">
                    <Icon name="check" size={16} /> {t('add.rec.done', { s: recSeconds })}
                  </div>
                  <audio controls src={recUrl} className="w-full" />
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      icon="rotate"
                      onClick={() => {
                        setRecState('idle');
                        setRecBlob(null);
                        setRecUrl(null);
                        setRecSeconds(0);
                      }}
                    >
                      {t('add.rec.again')}
                    </Button>
                  </div>
                </div>
              ) : null}
              {recError ? <div className="mt-3 rounded-lg border border-stamp/30 bg-stamp-tint px-3 py-2 text-[13px] text-stamp-2">{recError}</div> : null}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t('add.voice.spoken')} htmlFor="rec-lang">
                <Select id="rec-lang" value={voiceLang} onChange={(e) => setVoiceLang(e.target.value)}>
                  <option value="te-IN">{t('add.voice.langTe')}</option>
                  <option value="hi-IN">{t('add.voice.langHi')}</option>
                  <option value="en-IN">{t('add.langEn')}</option>
                </Select>
              </Field>
              <Field label={t('add.listing.titleLabel')} htmlFor="rec-title">
                <input id="rec-title" value={title} onChange={(e) => setTitle(e.target.value)} className={inputClass} placeholder={t('add.voice.titlePlaceholder')} maxLength={80} />
              </Field>
            </div>
            <PrivacyNote text={t('add.voice.privacy')} />
            <Button type="submit" variant="primary" icon="sparkle" loading={busy} disabled={recState !== 'done'}>
              {busy ? stage : t('add.voice.submit')}
            </Button>
          </form>
        ) : null}

        {tab === 'manual' ? (
          <form onSubmit={submitManual} className="space-y-3">
            <p className="text-[13.5px] leading-relaxed text-ink-2">
              {t('add.manual.intro')} <strong>{t('add.manual.introStrong')}</strong> {t('add.manual.intro2')}
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t('add.manual.rent')} htmlFor="m-rent">
                <input id="m-rent" inputMode="numeric" value={mRent} onChange={(e) => setMRent(e.target.value)} className={inputClass} placeholder="8000" />
              </Field>
              <Field label={t('add.manual.deposit')} htmlFor="m-dep">
                <input id="m-dep" inputMode="numeric" value={mDeposit} onChange={(e) => setMDeposit(e.target.value)} className={inputClass} placeholder="10000" />
              </Field>
              <Field label={t('add.manual.months')} htmlFor="m-months">
                <input id="m-months" inputMode="numeric" value={mMonths} onChange={(e) => setMMonths(e.target.value)} className={inputClass} placeholder="6" />
              </Field>
              <Field label={t('add.manual.rule')} htmlFor="m-rule">
                <Select id="m-rule" value={mRule} onChange={(e) => setMRule(e.target.value)}>
                  <option value="none">{t('add.manual.ruleNone')}</option>
                  <option value="full_deposit_before_months">{t('add.manual.ruleFull')}</option>
                  <option value="fixed_before_months">{t('add.manual.ruleFixed')}</option>
                  <option value="unknown_before_months">{t('add.manual.ruleUnknownBefore')}</option>
                  <option value="unknown">{t('add.manual.ruleUnknown')}</option>
                </Select>
              </Field>
              {(mRule === 'full_deposit_before_months' || mRule === 'fixed_before_months' || mRule === 'unknown_before_months') ? (
                <Field label={t('add.manual.ruleMonths')} htmlFor="m-rule-months">
                  <input id="m-rule-months" inputMode="numeric" value={mRuleMonths} onChange={(e) => setMRuleMonths(e.target.value)} className={inputClass} placeholder="6" />
                </Field>
              ) : null}
              {mRule === 'fixed_before_months' ? (
                <Field label={t('add.manual.ruleAmount')} htmlFor="m-rule-amount">
                  <input id="m-rule-amount" inputMode="numeric" value={mRuleAmount} onChange={(e) => setMRuleAmount(e.target.value)} className={inputClass} placeholder="2500" />
                </Field>
              ) : null}
            </div>
            <label className="flex items-start gap-2 text-[13.5px] text-ink-2">
              <input type="checkbox" checked={mNoFees} onChange={(e) => setMNoFees(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[color:var(--color-ink)]" />
              <span>{t('add.manual.noFees')}</span>
            </label>
            <Button type="submit" variant="primary" icon="check" loading={busy}>
              {busy ? stage : t('add.manual.save')}
            </Button>
          </form>
        ) : null}

        {error ? (
          <div className="mt-3 rounded-lg border border-stamp/30 bg-stamp-tint px-3 py-2.5 text-sm text-stamp-2" role="alert">
            {error}
          </div>
        ) : null}
      </div>
    </Sheet>
  );
}

function PrivacyNote({ text }: { text: string }) {
  return (
    <div className="flex items-start gap-2 rounded-lg border border-rule bg-surface-2/70 px-3 py-2 text-[12px] leading-relaxed text-ink-3">
      <Icon name="shield" size={14} className="mt-0.5 shrink-0" />
      <span>{text}</span>
    </div>
  );
}
