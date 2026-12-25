'use client';

import React from 'react';
import type { OfferId } from '@/lib/engine/types';
import type { SessionViewData } from '@/lib/client/types';
import { ApiError, apiFetch, jsonBody } from '@/lib/client/api';
import { BLUR_WARN_THRESHOLD, sharpnessScore } from '@/lib/client/imageQuality';
import { Button, Field, Icon, Select, Sheet, inputClass, textareaClass } from '../ui';

type Tab = 'listing' | 'voice' | 'doc' | 'record' | 'manual';

const TABS: { id: Tab; label: string; icon: 'text' | 'mic' | 'photo' | 'record' | 'edit' }[] = [
  { id: 'listing', label: 'Listing text', icon: 'text' },
  { id: 'voice', label: 'Voice note', icon: 'mic' },
  { id: 'doc', label: 'Agreement photo / PDF', icon: 'photo' },
  { id: 'record', label: 'Record voice', icon: 'record' },
  { id: 'manual', label: 'Enter terms', icon: 'edit' },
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
    setStage(
      kind === 'voice'
        ? 'Transcribing with Sarvam Saaras and extracting terms…'
        : kind === 'document'
          ? 'Reading the document with Sarvam Document AI…'
          : 'Reading the text and extracting terms…',
    );
    try {
      const res = await apiFetch<{ result: { warnings?: string[]; claimsAdded: number; processingMode: string }; view: SessionViewData | null }>(`/api/sessions/${session.id}/evidence`, {
        method: 'POST',
        body: form,
      });
      if (res.view) onUpdated(res.view);
      const warns = res.result.warnings ?? [];
      onToast(
        `${kind === 'voice' ? 'Voice note' : kind === 'document' ? 'Document' : 'Listing'} added · ${res.result.claimsAdded} term${res.result.claimsAdded === 1 ? '' : 's'} extracted${res.result.processingMode === 'cached' ? ' (saved extraction from a real run)' : ''}.${warns.length ? ' ' + warns[0] : ''}`,
        'success',
      );
      resetInputs();
      onClose();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not process this evidence. Please try again.');
    } finally {
      setBusy(false);
      setStage('');
    }
  }

  async function submitListing(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) {
      setError('Paste the listing or message text first.');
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
      setError(tab === 'record' ? 'Record a voice note first.' : 'Choose an audio file first.');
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
      setError('Choose a photo or PDF of the agreement.');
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
        setRecError('Recording is not supported in this browser. Upload an audio file instead.');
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
      setRecError('Microphone permission was not granted. You can upload an audio file instead.');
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
    setStage('Saving your terms…');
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
        onToast('Terms saved as your assumptions. You can replace them with evidence later.', 'success');
        resetInputs();
        onClose();
      } else {
        setError('Enter at least one term.');
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save these terms.');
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
          <div className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-ink-3">Add evidence</div>
          <div className="font-display text-[22px] font-semibold leading-tight">What did {offerName} say?</div>
        </div>
      }
    >
      {/* Offer selector */}
      <div className="mb-4 flex items-center gap-2">
        <span className="text-[13px] text-ink-2">This belongs to</span>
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
      <div className="flex gap-1 overflow-x-auto no-scrollbar border-b border-rule pb-2" role="tablist" aria-label="Evidence type">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => {
              setTab(t.id);
              setError(null);
            }}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-[13px] font-medium transition-colors ${tab === t.id ? 'bg-ink text-paper' : 'text-ink-2 hover:bg-surface-2 hover:text-ink'}`}
          >
            <Icon name={t.icon} size={15} />
            {t.label}
          </button>
        ))}
      </div>

      <div className="mt-4">
        {tab === 'listing' ? (
          <form onSubmit={submitListing} className="space-y-3">
            <Field label="Paste the listing or a message" hint="English, Telugu, Hindi or a mix — the language is detected automatically." htmlFor="listing-text">
              <textarea id="listing-text" value={text} onChange={(e) => setText(e.target.value)} rows={7} className={textareaClass} placeholder={'e.g. Single room · Rent ₹8,000/month · Deposit ₹10,000 refundable · Minimum stay 6 months…'} maxLength={20000} />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Label (optional)" htmlFor="listing-title">
                <input id="listing-title" value={title} onChange={(e) => setTitle(e.target.value)} className={inputClass} placeholder="e.g. MagicBricks listing" maxLength={80} />
              </Field>
              <Field label="Language" htmlFor="listing-lang">
                <Select id="listing-lang" value={language} onChange={(e) => setLanguage(e.target.value)}>
                  <option value="auto">Detect automatically</option>
                  <option value="en-IN">English</option>
                  <option value="te-IN">Telugu</option>
                  <option value="hi-IN">Hindi</option>
                </Select>
              </Field>
            </div>
            <PrivacyNote text="Pasted text is sent to Sarvam 105B to extract terms. It is stored only for this comparison and you can delete it at any time." />
            <Button type="submit" variant="primary" icon="sparkle" loading={busy}>
              {busy ? stage : 'Read this listing'}
            </Button>
          </form>
        ) : null}

        {tab === 'voice' ? (
          <form onSubmit={submitVoice} className="space-y-3">
            <Field label="Upload the operator’s voice note" hint="WAV, MP3, M4A, WebM, OGG or FLAC · up to 15 MB. Telugu-English code-mixed speech is supported." htmlFor="voice-file">
              <input
                id="voice-file"
                type="file"
                accept="audio/*,.wav,.mp3,.m4a,.webm,.ogg,.flac"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                className="block w-full cursor-pointer rounded-lg border border-rule-strong bg-white p-2 text-[13.5px] file:mr-3 file:rounded-md file:border-0 file:bg-ink file:px-3 file:py-1.5 file:text-[13px] file:font-medium file:text-paper"
              />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Spoken language" htmlFor="voice-lang">
                <Select id="voice-lang" value={voiceLang} onChange={(e) => setVoiceLang(e.target.value)}>
                  <option value="te-IN">Telugu (with English words)</option>
                  <option value="hi-IN">Hindi (with English words)</option>
                  <option value="en-IN">English</option>
                </Select>
              </Field>
              <Field label="Label (optional)" htmlFor="voice-title">
                <input id="voice-title" value={title} onChange={(e) => setTitle(e.target.value)} className={inputClass} placeholder="e.g. Operator voice note" maxLength={80} />
              </Field>
            </div>
            <PrivacyNote text="Audio is sent to Sarvam Saaras for transcription with word timestamps, then to Mayura for translation and Sarvam 105B for term extraction. It is stored only for this comparison and never shared with operator links." />
            <Button type="submit" variant="primary" icon="sparkle" loading={busy}>
              {busy ? stage : 'Transcribe & extract terms'}
            </Button>
          </form>
        ) : null}

        {tab === 'doc' ? (
          <form onSubmit={submitDoc} className="space-y-3">
            <Field label="Upload a photo or PDF of the agreement / written terms" hint="JPG, PNG, WebP or PDF · up to 15 MB. A clear, well-lit photo works best." htmlFor="doc-file">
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
                  <strong>This photo looks blurry.</strong> Amounts may be misread. Retake it in good light if you can — or continue, and CHECKOUT will flag the photo so you can check every extracted value against the original.
                </span>
              </div>
            ) : null}
            <Field label="Label (optional)" htmlFor="doc-title">
              <input id="doc-title" value={title} onChange={(e) => setTitle(e.target.value)} className={inputClass} placeholder="e.g. Licence agreement, page 1" maxLength={80} />
            </Field>
            <PrivacyNote text="The document is sent to Sarvam Document AI Extract, which returns the fields it finds with a confidence score and the page region where each one appears. The original stays private to this comparison." />
            <Button type="submit" variant="primary" icon="sparkle" loading={busy}>
              {busy ? stage : 'Read this document'}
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
                  <p className="mt-1 text-[14px] text-ink-2">Record the operator speaking in person or on speakerphone.</p>
                  <Button type="button" variant="stamp" icon="record" onClick={startRecording} className="mt-1">
                    Start recording
                  </Button>
                </div>
              ) : null}
              {recState === 'recording' ? (
                <div className="flex flex-col items-center gap-2 py-4 text-center">
                  <span className="flex items-center gap-2 font-mono text-[22px] font-semibold text-stamp">
                    <span className="h-2.5 w-2.5 rounded-full bg-stamp animate-pulse-dot" />
                    {String(Math.floor(recSeconds / 60)).padStart(2, '0')}:{String(recSeconds % 60).padStart(2, '0')}
                  </span>
                  <p className="text-[13px] text-ink-2">Recording… tap stop when they finish.</p>
                  <Button type="button" variant="primary" icon="stop" onClick={stopRecording} className="mt-1">
                    Stop recording
                  </Button>
                </div>
              ) : null}
              {recState === 'done' && recUrl ? (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-[13.5px] text-exit-2">
                    <Icon name="check" size={16} /> Recorded {recSeconds}s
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
                      Record again
                    </Button>
                  </div>
                </div>
              ) : null}
              {recError ? <div className="mt-3 rounded-lg border border-stamp/30 bg-stamp-tint px-3 py-2 text-[13px] text-stamp-2">{recError}</div> : null}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Spoken language" htmlFor="rec-lang">
                <Select id="rec-lang" value={voiceLang} onChange={(e) => setVoiceLang(e.target.value)}>
                  <option value="te-IN">Telugu (with English words)</option>
                  <option value="hi-IN">Hindi (with English words)</option>
                  <option value="en-IN">English</option>
                </Select>
              </Field>
              <Field label="Label (optional)" htmlFor="rec-title">
                <input id="rec-title" value={title} onChange={(e) => setTitle(e.target.value)} className={inputClass} placeholder="e.g. Conversation at the PG office" maxLength={80} />
              </Field>
            </div>
            <PrivacyNote text="The recording is sent to Sarvam Saaras for transcription and kept private to this comparison. Recording needs microphone permission; nothing is uploaded until you press the button below." />
            <Button type="submit" variant="primary" icon="sparkle" loading={busy} disabled={recState !== 'done'}>
              {busy ? stage : 'Transcribe & extract terms'}
            </Button>
          </form>
        ) : null}

        {tab === 'manual' ? (
          <form onSubmit={submitManual} className="space-y-3">
            <p className="text-[13.5px] leading-relaxed text-ink-2">
              No document or voice note? Enter what you know. These are saved as <strong>your assumptions</strong> and can be replaced by evidence later.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Monthly rent (₹)" htmlFor="m-rent">
                <input id="m-rent" inputMode="numeric" value={mRent} onChange={(e) => setMRent(e.target.value)} className={inputClass} placeholder="8000" />
              </Field>
              <Field label="Security deposit (₹)" htmlFor="m-dep">
                <input id="m-dep" inputMode="numeric" value={mDeposit} onChange={(e) => setMDeposit(e.target.value)} className={inputClass} placeholder="10000" />
              </Field>
              <Field label="Minimum stay (months)" htmlFor="m-months">
                <input id="m-months" inputMode="numeric" value={mMonths} onChange={(e) => setMMonths(e.target.value)} className={inputClass} placeholder="6" />
              </Field>
              <Field label="If you leave early" htmlFor="m-rule">
                <Select id="m-rule" value={mRule} onChange={(e) => setMRule(e.target.value)}>
                  <option value="none">Full deposit returned whenever I leave</option>
                  <option value="full_deposit_before_months">Entire deposit forfeited before the lock-in</option>
                  <option value="fixed_before_months">A fixed amount is deducted before the lock-in</option>
                  <option value="unknown_before_months">Returned after lock-in; earlier not addressed</option>
                  <option value="unknown">Not clear</option>
                </Select>
              </Field>
              {(mRule === 'full_deposit_before_months' || mRule === 'fixed_before_months' || mRule === 'unknown_before_months') ? (
                <Field label="Lock-in length (months)" htmlFor="m-rule-months">
                  <input id="m-rule-months" inputMode="numeric" value={mRuleMonths} onChange={(e) => setMRuleMonths(e.target.value)} className={inputClass} placeholder="6" />
                </Field>
              ) : null}
              {mRule === 'fixed_before_months' ? (
                <Field label="Amount deducted (₹)" htmlFor="m-rule-amount">
                  <input id="m-rule-amount" inputMode="numeric" value={mRuleAmount} onChange={(e) => setMRuleAmount(e.target.value)} className={inputClass} placeholder="2500" />
                </Field>
              ) : null}
            </div>
            <label className="flex items-start gap-2 text-[13.5px] text-ink-2">
              <input type="checkbox" checked={mNoFees} onChange={(e) => setMNoFees(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[color:var(--color-ink)]" />
              <span>I confirm there are no other charges beyond rent (no maintenance, electricity, one-time or registration fees).</span>
            </label>
            <Button type="submit" variant="primary" icon="check" loading={busy}>
              {busy ? stage : 'Save terms'}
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
