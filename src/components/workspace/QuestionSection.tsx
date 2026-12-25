'use client';

import React from 'react';
import type { OfferId, OperatorReply } from '@/lib/engine/types';
import type { SessionViewData } from '@/lib/client/types';
import { formatDateShort } from '@/lib/engine/dates';
import { formatINR } from '@/lib/engine/money';
import { ApiError, apiFetch, jsonBody } from '@/lib/client/api';
import { Badge, Button, Card, Eyebrow, Icon, Select, Spinner, Stamp, inputClass, textareaClass } from '../ui';
import type { DrawerTarget } from './EvidenceDrawer';

type QLang = 'te-IN' | 'hi-IN' | 'en-IN';

interface GeneratedQuestion {
  english: string;
  local: string;
  language: QLang;
  offerId: OfferId;
  depositPaise: number;
  warning?: string;
}

interface OperatorLinkInfo {
  id: string;
  offerId: OfferId;
  offerName: string;
  questionEnglish: string;
  questionLocal: string;
  questionLanguage: string;
  askedForStay: { checkIn: string; checkOut: string };
  expiresAt: string;
  status: string;
  url: string;
}

const LANG_TABS: { code: QLang; label: string; native: string }[] = [
  { code: 'te-IN', label: 'Telugu', native: 'తెలుగు' },
  { code: 'hi-IN', label: 'Hindi', native: 'हिंदी' },
  { code: 'en-IN', label: 'English', native: 'English' },
];

function langFont(lang: string): string {
  if (lang.startsWith('te')) return 'font-telugu';
  if (lang.startsWith('hi')) return 'font-devanagari';
  return '';
}

// De-duplicates identical in-flight question drafts (React strict mode mounts effects twice in dev).
const inflightQuestions = new Map<string, Promise<GeneratedQuestion>>();

export function QuestionSection({
  view,
  onUpdated,
  onToast,
  onOpenEvidence,
  onSelectRevision,
  busy,
  highlight,
}: {
  view: SessionViewData;
  onUpdated: (v: SessionViewData) => void;
  onToast: (text: string, tone?: 'info' | 'error' | 'success') => void;
  onOpenEvidence: (t: DrawerTarget) => void;
  onSelectRevision: (offerId: OfferId, revisionId: string | null) => Promise<void>;
  busy?: boolean;
  highlight?: boolean;
}) {
  const { session, comparison } = view;
  const decisive = comparison.decisive;
  const name = (id: OfferId) => session.offers[id].name;

  const [language, setLanguage] = React.useState<QLang>('te-IN');
  const [question, setQuestion] = React.useState<GeneratedQuestion | null>(null);
  const [qError, setQError] = React.useState<string | null>(null);
  const [qLoading, setQLoading] = React.useState(false);
  const [editedLocal, setEditedLocal] = React.useState('');
  const [editing, setEditing] = React.useState(false);
  const [copied, setCopied] = React.useState(false);

  const [link, setLink] = React.useState<OperatorLinkInfo | null>(null);
  const [qr, setQr] = React.useState<string | null>(null);
  const [linkLoading, setLinkLoading] = React.useState(false);
  const [linkError, setLinkError] = React.useState<string | null>(null);
  const [copiedLink, setCopiedLink] = React.useState(false);

  const [manualOpen, setManualOpen] = React.useState(false);
  const [manualOffer, setManualOffer] = React.useState<OfferId>(decisive?.offerId ?? 'A');
  const [manualText, setManualText] = React.useState('');
  const [manualBusy, setManualBusy] = React.useState(false);
  const [manualError, setManualError] = React.useState<string | null>(null);

  const [speaking, setSpeaking] = React.useState(false);
  const audioRef = React.useRef<HTMLAudioElement | null>(null);
  const cacheRef = React.useRef<Partial<Record<QLang, GeneratedQuestion>>>({});

  const decisiveKey = decisive ? `${decisive.offerId}:${decisive.thresholdPaise}:${session.stay.checkOut}:${session.version}` : 'none';

  // Generate the decisive question when the decisive analysis or stay changes.
  React.useEffect(() => {
    if (!decisive) {
      setQuestion(null);
      return;
    }
    let cancelled = false;
    const cached = cacheRef.current[language];
    if (cached && cached.english.includes(formatDateShort(session.stay.checkIn)) && cached.english.includes(formatDateShort(session.stay.checkOut))) {
      setQuestion(cached);
      setEditedLocal(cached.local);
      return;
    }
    setQLoading(true);
    setQError(null);
    const key = `${session.id}:${language}:${session.stay.checkIn}:${session.stay.checkOut}:${decisive.offerId}:${decisive.thresholdPaise}`;
    let p = inflightQuestions.get(key);
    if (!p) {
      p = apiFetch<GeneratedQuestion>(`/api/sessions/${session.id}/question`, {
        method: 'POST',
        ...jsonBody({ offerId: decisive.offerId, language }),
      }).finally(() => {
        setTimeout(() => inflightQuestions.delete(key), 5000);
      });
      inflightQuestions.set(key, p);
    }
    p.then((q) => {
        if (cancelled) return;
        cacheRef.current[language] = q;
        setQuestion(q);
        setEditedLocal(q.local);
        setEditing(false);
      })
      .catch((e) => {
        if (!cancelled) setQError(e instanceof ApiError ? e.message : 'Could not draft the question.');
      })
      .finally(() => {
        if (!cancelled) setQLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [decisiveKey, language, session.id]);

  async function copyText(text: string, which: 'q' | 'link') {
    try {
      await navigator.clipboard.writeText(text);
      if (which === 'q') {
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      } else {
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 1800);
      }
      onToast(which === 'q' ? 'Question copied.' : 'Operator link copied.', 'success');
    } catch {
      onToast('Copy failed. Select the text and copy it manually.', 'error');
    }
  }

  async function createLink() {
    if (!decisive) return;
    setLinkLoading(true);
    setLinkError(null);
    try {
      const res = await apiFetch<{ request: Omit<OperatorLinkInfo, 'url'>; token: string; url: string }>(`/api/sessions/${session.id}/operator-requests`, {
        method: 'POST',
        ...jsonBody({ offerId: decisive.offerId, language }),
      });
      const info: OperatorLinkInfo = { ...res.request, url: `${window.location.origin}${res.url}` };
      setLink(info);
      // Refresh the session so the request appears in history/operator list.
      const fresh = await apiFetch<SessionViewData>(`/api/sessions/${session.id}`);
      onUpdated(fresh);
      try {
        const QRCode = (await import('qrcode')).default;
        const dataUrl = await QRCode.toDataURL(info.url, { width: 220, margin: 1, color: { dark: '#12211e', light: '#fbfbf8' } });
        setQr(dataUrl);
      } catch {
        setQr(null);
      }
    } catch (e) {
      setLinkError(e instanceof ApiError ? e.message : 'Could not create the operator link.');
    } finally {
      setLinkLoading(false);
    }
  }

  async function listenQuestion() {
    const text = editing ? editedLocal : question?.local ?? '';
    if (!text) return;
    setSpeaking(true);
    try {
      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ sessionId: session.id, text, language, gender: 'female' }),
      });
      if (!res.ok) throw new Error('tts');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      if (audioRef.current) {
        audioRef.current.pause();
      }
      const audio = new Audio(url);
      audioRef.current = audio;
      audio.onended = () => setSpeaking(false);
      audio.onerror = () => setSpeaking(false);
      await audio.play();
    } catch {
      setSpeaking(false);
      onToast('Spoken playback is unavailable right now.', 'error');
    }
  }

  async function submitManual(e: React.FormEvent) {
    e.preventDefault();
    if (!manualText.trim()) return;
    setManualBusy(true);
    setManualError(null);
    try {
      const res = await apiFetch<{ reply: OperatorReply; view: SessionViewData | null }>(`/api/sessions/${session.id}/replies`, {
        method: 'POST',
        ...jsonBody({ offerId: manualOffer, text: manualText.trim() }),
      });
      if (res.view) onUpdated(res.view);
      setManualText('');
      setManualOpen(false);
      const kindLabel =
        res.reply.kind === 'vague'
          ? 'That reply is vague — the comparison is unchanged.'
          : res.reply.kind === 'specific_claim'
            ? res.reply.deductionAmountPaise !== null
              ? `Recorded as a new claim of ${formatINR(res.reply.deductionAmountPaise ?? 0)} (not in writing).`
              : 'Recorded as a specific claim.'
            : res.reply.kind === 'revised_offer'
              ? 'Recorded as a revised written offer. You can choose to apply it.'
              : res.reply.kind === 'refusal'
                ? 'Recorded as a refusal to answer.'
                : 'Reply recorded.';
      onToast(kindLabel, res.reply.kind === 'vague' || res.reply.kind === 'refusal' ? 'info' : 'success');
    } catch (err) {
      setManualError(err instanceof ApiError ? err.message : 'Could not read that reply.');
    } finally {
      setManualBusy(false);
    }
  }

  const openRequests = session.operatorRequests.filter((r) => r.questionEnglish || r.questionLocal).slice().reverse();
  const localText = editing ? editedLocal : question?.local ?? '';
  const isNonEnglish = language !== 'en-IN';

  return (
    <section id="question" aria-labelledby="question-title" className={highlight ? 'scroll-mt-20' : ''}>
      <Card className="p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <Eyebrow>The one question</Eyebrow>
            <h2 id="question-title" className="mt-1 font-display text-[26px] font-semibold leading-tight sm:text-[30px]">
              {decisive ? 'Ask the one thing that decides it' : 'Nothing to ask right now'}
            </h2>
          </div>
          {decisive ? (
            <div className="flex items-center gap-1 rounded-lg border border-rule bg-surface-2 p-0.5" role="tablist" aria-label="Question language">
              {LANG_TABS.map((t) => (
                <button
                  key={t.code}
                  type="button"
                  role="tab"
                  aria-selected={language === t.code}
                  onClick={() => setLanguage(t.code)}
                  className={`rounded-md px-2.5 py-1.5 text-[13px] transition-colors ${language === t.code ? 'bg-white font-medium text-ink shadow-sm' : 'text-ink-2 hover:text-ink'} ${langFont(t.code)}`}
                >
                  {t.native}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        {!decisive ? (
          <div className="mt-4 flex items-start gap-3 rounded-xl border border-exit/25 bg-exit-tint/50 px-4 py-3.5">
            <Icon name="check" size={18} className="mt-0.5 shrink-0 text-exit" />
            <div>
              <p className="text-[15px] font-medium leading-snug text-ink">{comparison.noQuestionReason ?? 'No unresolved term changes the decision for this stay.'}</p>
              {comparison.status === 'winner' ? (
                <p className="mt-1 text-[13.5px] leading-relaxed text-ink-2">
                  You don’t need to ask the operator anything to decide. If you move your departure date, CHECKOUT will tell you when a question becomes worth asking.
                </p>
              ) : null}
            </div>
          </div>
        ) : (
          <>
            {/* Threshold context */}
            <div className="mt-4 rounded-xl border border-ink/15 bg-surface-2/80 px-4 py-3 text-[14px] leading-relaxed text-ink-2">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <span className="font-medium text-ink">{name(decisive.offerId)}</span> costs <span className="font-mono text-[12.5px]">{formatINR(decisive.offerBasePaise)}</span> before any deposit deduction.{' '}
                <span className="font-medium text-ink">{name(decisive.offerId === 'A' ? 'B' : 'A')}</span> costs <span className="font-mono text-[12.5px]">{formatINR(decisive.otherOfferNetPaise)}</span>.
              </div>
              <div className="mt-1">
                So {name(decisive.offerId)} is cheaper only if the deduction is <strong>below {formatINR(decisive.thresholdPaise)}</strong>. At exactly {formatINR(decisive.thresholdPaise)} it’s a tie. Above it, {name(decisive.offerId === 'A' ? 'B' : 'A')} wins.
              </div>
            </div>

            <div className="mt-4 grid gap-5 lg:grid-cols-[1.15fr_0.85fr]">
              {/* Left: the question */}
              <div>
                <div className="rounded-xl border border-rule bg-white p-4">
                  {qLoading ? (
                    <div className="flex items-center gap-2 py-6 text-[14px] text-ink-2">
                      <Spinner size={17} /> Drafting the question in {LANG_TABS.find((t) => t.code === language)?.label}…
                    </div>
                  ) : qError ? (
                    <div className="rounded-lg border border-stamp/30 bg-stamp-tint px-3 py-2.5 text-sm text-stamp-2">
                      {qError}{' '}
                      <button type="button" className="font-medium underline" onClick={() => setLanguage((l) => (l === 'te-IN' ? 'hi-IN' : 'te-IN'))}>
                        Try again
                      </button>
                    </div>
                  ) : question ? (
                    <>
                      {editing ? (
                        <textarea
                          value={editedLocal}
                          onChange={(e) => setEditedLocal(e.target.value)}
                          rows={4}
                          lang={language.startsWith('te') ? 'te' : language.startsWith('hi') ? 'hi' : 'en'}
                          className={`${textareaClass} text-[17px] leading-relaxed ${langFont(language)}`}
                          aria-label="Edit the question"
                        />
                      ) : (
                        <p lang={language.startsWith('te') ? 'te' : language.startsWith('hi') ? 'hi' : 'en'} className={`text-[19px] font-medium leading-[1.65] text-ink sm:text-[21px] ${langFont(language)}`}>
                          {localText}
                        </p>
                      )}

                      {isNonEnglish ? (
                        <div className="mt-3 border-t border-dashed border-rule pt-3">
                          <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-3">English version (what it says)</div>
                          <p className="mt-1 text-[13.5px] leading-relaxed text-ink-2">{question.english}</p>
                        </div>
                      ) : null}

                      {question.warning ? (
                        <div className="mt-2 flex items-start gap-1.5 rounded-lg bg-amber-tint px-2.5 py-2 text-[12.5px] text-amber">
                          <Icon name="alert" size={14} className="mt-0.5 shrink-0" />
                          {question.warning}
                        </div>
                      ) : null}

                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <Button size="sm" variant="secondary" icon="speaker" onClick={listenQuestion} loading={speaking}>
                          Listen
                        </Button>
                        <Button size="sm" variant="secondary" icon={copied ? 'check' : 'copy'} onClick={() => copyText(localText, 'q')}>
                          {copied ? 'Copied' : 'Copy'}
                        </Button>
                        <Button size="sm" variant="ghost" icon={editing ? 'check' : 'edit'} onClick={() => setEditing((v) => !v)}>
                          {editing ? 'Done editing' : 'Edit before sending'}
                        </Button>
                      </div>
                      <p className="mt-2.5 text-[11.5px] leading-relaxed text-ink-3">
                        Written in {LANG_TABS.find((t) => t.code === language)?.label} with your exact dates and deposit. Amounts and dates are checked after translation. Review it — the operator receives only what you send.
                      </p>
                    </>
                  ) : null}
                </div>
              </div>

              {/* Right: operator link */}
              <div className="rounded-xl border border-rule bg-surface-2/50 p-4">
                <div className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-ink-3">Send it to {name(decisive.offerId)}</div>
                {!link ? (
                  <>
                    <p className="mt-2 text-[13.5px] leading-relaxed text-ink-2">
                      Create a private link for the operator. They see only this question, their PG’s name and your stay dates — never your other offer, recordings or documents.
                    </p>
                    <Button variant="primary" icon="link" className="mt-3 w-full" onClick={createLink} loading={linkLoading}>
                      Create operator link
                    </Button>
                    <p className="mt-2 text-[11.5px] text-ink-3">Link expires after 72 hours. No login needed for the operator.</p>
                  </>
                ) : (
                  <div className="mt-2 space-y-3">
                    <div className="flex items-start gap-3">
                      {qr ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={qr} alt="QR code for the operator link" className="h-[110px] w-[110px] shrink-0 rounded-lg border border-rule bg-white p-1" />
                      ) : null}
                      <div className="min-w-0 flex-1">
                        <div className="text-[13px] font-medium text-ink">Link ready for {link.offerName}</div>
                        <div className="mt-1 truncate rounded-md border border-rule bg-white px-2 py-1.5 font-mono text-[11.5px] text-ink-2" title={link.url}>
                          {link.url}
                        </div>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          <Button size="sm" variant="primary" icon={copiedLink ? 'check' : 'copy'} onClick={() => copyText(link.url, 'link')}>
                            {copiedLink ? 'Copied' : 'Copy link'}
                          </Button>
                          <a href={link.url} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-rule-strong bg-surface px-3 text-[13px] font-medium text-ink hover:border-ink">
                            <Icon name="external" size={14} />
                            Open operator view
                          </a>
                        </div>
                      </div>
                    </div>
                    <p className="text-[11.5px] leading-relaxed text-ink-3">
                      Open it in a second browser or on your phone to act as the operator. When they reply, refresh this page — the reply appears under “Replies”.
                    </p>
                  </div>
                )}
                {linkError ? <div className="mt-2 rounded-lg border border-stamp/30 bg-stamp-tint px-3 py-2 text-[13px] text-stamp-2">{linkError}</div> : null}

                {openRequests.length > 0 ? (
                  <div className="mt-4 border-t border-rule pt-3">
                    <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-3">Links you created</div>
                    <ul className="mt-1.5 space-y-1.5">
                      {openRequests.map((r) => (
                        <li key={r.id} className="flex items-center justify-between gap-2 text-[12.5px]">
                          <span className="text-ink-2">
                            {r.offerName} · {r.questionLanguage === 'te-IN' ? 'Telugu' : r.questionLanguage === 'hi-IN' ? 'Hindi' : 'English'} · {formatDateShort(r.askedForStay.checkIn)} → {formatDateShort(r.askedForStay.checkOut)}
                          </span>
                          <Badge tone={r.status === 'answered' ? 'exit' : 'amber'}>{r.status === 'answered' ? 'Answered' : 'Waiting'}</Badge>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                <div className="mt-4 border-t border-rule pt-3">
                  <button
                    type="button"
                    onClick={() => setManualOpen((v) => !v)}
                    aria-expanded={manualOpen}
                    className="flex w-full items-center justify-between text-left text-[13px] font-medium text-ink-2 hover:text-ink"
                  >
                    <span>They replied another way? Add their reply</span>
                    <Icon name={manualOpen ? 'chevron-down' : 'chevron-right'} size={15} />
                  </button>
                  {manualOpen ? (
                    <form onSubmit={submitManual} className="mt-3 space-y-2.5">
                      <label className="block">
                        <span className="mb-1 block text-[12px] text-ink-3">Which PG replied?</span>
                        <Select value={manualOffer} onChange={(e) => setManualOffer(e.target.value as OfferId)} aria-label="Which PG replied">
                          <option value="A">PG A · {name('A')}</option>
                          <option value="B">PG B · {name('B')}</option>
                        </Select>
                      </label>
                      <label className="block">
                        <span className="mb-1 block text-[12px] text-ink-3">What did they say? (paste their message, in any language)</span>
                        <textarea value={manualText} onChange={(e) => setManualText(e.target.value)} rows={3} className={textareaClass} placeholder="e.g. ₹2,500 will be deducted. Or: don't worry, we'll adjust." maxLength={4000} />
                      </label>
                      {manualError ? <div className="rounded-lg border border-stamp/30 bg-stamp-tint px-3 py-2 text-[12.5px] text-stamp-2">{manualError}</div> : null}
                      <Button type="submit" variant="secondary" size="sm" icon="sparkle" loading={manualBusy} className="w-full">
                        Read this reply
                      </Button>
                      <p className="text-[11px] leading-snug text-ink-3">The reply is classified and translated. A vague answer changes nothing; a specific amount becomes an extra scenario; a revised written offer can become the new basis.</p>
                    </form>
                  ) : null}
                </div>
              </div>
            </div>
          </>
        )}
      </Card>

      <RepliesPanel
        view={view}
        onUpdated={onUpdated}
        onToast={onToast}
        onOpenEvidence={onOpenEvidence}
        onSelectRevision={onSelectRevision}
        busy={busy}
        onAskFollowUp={async (reply, lang) => {
          // Put the follow-up into the composer above by replacing the current question with a follow-up request.
          try {
            const q = await apiFetch<GeneratedQuestion>(`/api/sessions/${session.id}/question`, {
              method: 'POST',
              ...jsonBody({ offerId: reply.offerId, language: lang, followUpReplyId: reply.id }),
            });
            cacheRef.current[lang] = q;
            setLanguage(lang);
            setQuestion(q);
            setEditedLocal(q.local);
            setLink(null);
            setQr(null);
            document.getElementById('question')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            onToast('Follow-up drafted. Review it, then create a new operator link.', 'info');
          } catch (e) {
            onToast(e instanceof ApiError ? e.message : 'Could not draft the follow-up.', 'error');
          }
        }}
      />
    </section>
  );
}

function RepliesPanel({
  view,
  onUpdated,
  onToast,
  onOpenEvidence,
  onSelectRevision,
  busy,
  onAskFollowUp,
}: {
  view: SessionViewData;
  onUpdated: (v: SessionViewData) => void;
  onToast: (text: string, tone?: 'info' | 'error' | 'success') => void;
  onOpenEvidence: (t: DrawerTarget) => void;
  onSelectRevision: (offerId: OfferId, revisionId: string | null) => Promise<void>;
  busy?: boolean;
  onAskFollowUp: (reply: OperatorReply, lang: QLang) => Promise<void>;
}) {
  const { session, replies } = view;
  const name = (id: OfferId) => session.offers[id].name;
  const [followBusy, setFollowBusy] = React.useState<string | null>(null);

  if (replies.length === 0) return null;

  const sorted = [...replies].sort((a, b) => (a.receivedAt < b.receivedAt ? 1 : -1));

  return (
    <div className="mt-5 space-y-3" aria-live="polite">
      <div className="flex items-center gap-2">
        <Eyebrow>Replies from operators</Eyebrow>
        <span className="font-mono text-[10.5px] text-ink-3">{replies.length}</span>
      </div>
      {sorted.map((r) => {
        const revision = r.revisionId ? session.revisions.find((rv) => rv.id === r.revisionId) : null;
        const selected = r.revisionId ? session.selectedRevision[r.offerId] === r.revisionId : false;
        const kindBadge =
          r.kind === 'vague'
            ? { label: 'Vague reply', tone: 'amber' as const }
            : r.kind === 'specific_claim'
              ? { label: r.deductionAmountPaise !== null ? `Claim · ${formatINR(r.deductionAmountPaise ?? 0)}` : 'Specific claim', tone: 'carbon' as const }
              : r.kind === 'revised_offer'
                ? { label: 'Revised written offer', tone: 'exit' as const }
                : r.kind === 'refusal'
                  ? { label: 'Refusal', tone: 'stamp' as const }
                  : { label: 'Reply', tone: 'neutral' as const };
        return (
          <Card key={r.id} className="p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-2">PG {r.offerId} · {name(r.offerId)}</span>
                <Badge tone={kindBadge.tone}>{kindBadge.label}</Badge>
                {r.stale ? <Badge tone="amber" icon="clock">For a different stay</Badge> : null}
                {revision && selected ? <Badge tone="exit" icon="check">In use</Badge> : null}
              </div>
              <span className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-ink-3">
                {r.channel === 'operator_link' ? 'Via operator link' : 'Added by you'} · {new Date(r.receivedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
              </span>
            </div>

            <div className="mt-3">
              <p className={`text-[15.5px] leading-relaxed text-ink ${r.language?.startsWith('te') ? 'font-telugu' : r.language?.startsWith('hi') ? 'font-devanagari' : ''}`} lang={r.language?.startsWith('te') ? 'te' : r.language?.startsWith('hi') ? 'hi' : undefined}>
                “{r.text}”
              </p>
              {r.textTranslation && r.textTranslation !== r.text ? (
                <p className="mt-1 text-[13px] leading-relaxed text-ink-3">English: {r.textTranslation}</p>
              ) : null}
            </div>

            <div className="mt-2.5 flex items-start gap-2 rounded-lg bg-surface-2/80 px-3 py-2 text-[13px] leading-relaxed text-ink-2">
              <Icon name={r.kind === 'vague' || r.kind === 'refusal' ? 'alert' : r.kind === 'revised_offer' ? 'file-check' : 'info'} size={15} className={`mt-0.5 shrink-0 ${r.kind === 'vague' || r.kind === 'refusal' ? 'text-amber' : r.kind === 'revised_offer' ? 'text-exit' : 'text-carbon'}`} />
              <span>{r.kindExplanation}</span>
            </div>

            {r.prism ? (
              <div className="mt-1.5 font-mono text-[10px] uppercase tracking-[0.08em] text-ink-3">
                Prism read: {r.prism.choice.replace('_', ' ')} · {Math.round(r.prism.confidence * 100)}% decisive
              </div>
            ) : null}

            {r.stale ? (
              <div className="mt-3 rounded-lg border border-amber/30 bg-amber-tint/70 px-3 py-2 text-[12.5px] leading-relaxed text-amber">
                This reply was about a stay from {formatDateShort(r.askedForStay.checkIn)} to {formatDateShort(r.askedForStay.checkOut)}. Your dates have changed, so it is not applied to the current comparison.
              </div>
            ) : null}

            <div className="mt-3 flex flex-wrap items-center gap-2">
              {revision ? (
                selected ? (
                  <Button size="sm" variant="secondary" icon="rotate" onClick={() => onSelectRevision(r.offerId, null)} loading={busy}>
                    Stop using this revised offer
                  </Button>
                ) : (
                  <Button size="sm" variant="primary" icon="check" onClick={() => onSelectRevision(r.offerId, revision.id)} loading={busy} disabled={r.stale}>
                    Use this revised offer as the basis
                  </Button>
                )
              ) : null}
              {r.kind === 'specific_claim' && !r.stale ? (
                <Button
                  size="sm"
                  variant="secondary"
                  icon="edit"
                  loading={followBusy === r.id}
                  onClick={async () => {
                    setFollowBusy(r.id);
                    await onAskFollowUp(r, 'te-IN');
                    setFollowBusy(null);
                  }}
                >
                  Ask them to put it in writing
                </Button>
              ) : null}
              {r.kind === 'vague' || r.kind === 'refusal' ? (
                <Button
                  size="sm"
                  variant="secondary"
                  icon="question"
                  loading={followBusy === r.id}
                  onClick={async () => {
                    setFollowBusy(r.id);
                    await onAskFollowUp(r, 'te-IN');
                    setFollowBusy(null);
                  }}
                >
                  Ask again for the exact amount
                </Button>
              ) : null}
              {r.revisionId ? (
                <Button
                  size="sm"
                  variant="ghost"
                  icon="eye"
                  onClick={() => {
                    const claim = session.claims.find((c) => c.revisionId === r.revisionId && c.term === 'early_exit_deduction');
                    onOpenEvidence({ offerId: r.offerId, term: 'early_exit_deduction', claimId: claim?.id });
                  }}
                >
                  Inspect the original
                </Button>
              ) : null}
            </div>
          </Card>
        );
      })}
    </div>
  );
}
