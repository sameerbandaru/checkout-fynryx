'use client';

import React from 'react';
import { Button, Icon } from './ui';
import { useI18n } from '@/lib/i18n';

/**
 * "Speak your dates": records up to 28 seconds, sends the clip to /api/parse-stay
 * (Sarvam Dictate → structured JSON output, validated) and hands the dates back to the form.
 * The audio is processed for this request only and is not stored.
 */
export function VoiceStayInput({
  onParsed,
  className = '',
}: {
  onParsed: (p: { checkIn: string; checkOut: string; city: string | null; transcript: string }) => void;
  className?: string;
}) {
  const { t, apiLang } = useI18n();
  const [state, setState] = React.useState<'idle' | 'recording' | 'processing' | 'error'>('idle');
  const [seconds, setSeconds] = React.useState(0);
  const [message, setMessage] = React.useState<string | null>(null);
  const [heard, setHeard] = React.useState<string | null>(null);
  const recorderRef = React.useRef<MediaRecorder | null>(null);
  const chunksRef = React.useRef<Blob[]>([]);
  const timerRef = React.useRef<ReturnType<typeof setInterval> | null>(null);
  const autoStopRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (autoStopRef.current) clearTimeout(autoStopRef.current);
      try {
        recorderRef.current?.stream.getTracks().forEach((tr) => tr.stop());
      } catch {
        // ignore
      }
    };
  }, []);

  function clearTimers() {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
    if (autoStopRef.current) clearTimeout(autoStopRef.current);
    autoStopRef.current = null;
  }

  async function start() {
    setMessage(null);
    setHeard(null);
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
        setState('error');
        setMessage(t('stayvoice.unsupported'));
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';
      const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      chunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((tr) => tr.stop());
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || 'audio/webm' });
        void send(blob);
      };
      recorderRef.current = rec;
      rec.start();
      setState('recording');
      setSeconds(0);
      timerRef.current = setInterval(() => setSeconds((s) => s + 1), 1000);
      autoStopRef.current = setTimeout(() => stop(), 28_000);
    } catch {
      setState('error');
      setMessage(t('stayvoice.micError'));
    }
  }

  function stop() {
    clearTimers();
    try {
      recorderRef.current?.stop();
    } catch {
      // ignore
    }
  }

  async function send(blob: Blob) {
    setState('processing');
    try {
      const fd = new FormData();
      fd.append('file', new File([blob], 'stay.webm', { type: blob.type || 'audio/webm' }));
      if (apiLang !== 'en-IN') fd.append('language', apiLang);
      const res = await fetch('/api/parse-stay', { method: 'POST', body: fd, credentials: 'same-origin' });
      const j = (await res.json().catch(() => null)) as
        | { ok: true; checkIn: string; checkOut: string; city: string | null; transcript: string }
        | { ok: false; transcript?: string; message?: string }
        | { error?: { message?: string } }
        | null;
      if (!res.ok) {
        setState('error');
        setMessage((j as { error?: { message?: string } } | null)?.error?.message ?? t('stayvoice.error'));
        return;
      }
      if (!j || !('ok' in j) || !j.ok) {
        setState('error');
        setHeard((j as { transcript?: string } | null)?.transcript ?? null);
        setMessage((j as { message?: string } | null)?.message ?? t('stayvoice.notUnderstood'));
        return;
      }
      setHeard(j.transcript);
      setState('idle');
      onParsed({ checkIn: j.checkIn, checkOut: j.checkOut, city: j.city, transcript: j.transcript });
    } catch {
      setState('error');
      setMessage(t('stayvoice.error'));
    }
  }

  return (
    <div className={className}>
      <div className="flex flex-wrap items-center gap-2">
        {state === 'recording' ? (
          <Button type="button" variant="stamp" icon="stop" onClick={stop}>
            {t('stayvoice.stop')} · {seconds}s
          </Button>
        ) : (
          <Button type="button" variant="secondary" icon="mic" loading={state === 'processing'} onClick={start} disabled={state === 'processing'}>
            {state === 'processing' ? t('stayvoice.processing') : t('stayvoice.cta')}
          </Button>
        )}
        <span className="max-w-md text-[11.5px] leading-snug text-ink-3">{state === 'recording' ? t('stayvoice.recording') : t('stayvoice.hint')}</span>
      </div>
      {heard ? (
        <div className="mt-2 rounded-lg bg-surface-2 px-3 py-2 text-[12.5px] leading-snug text-ink-2">
          <span className="mr-1 font-mono text-[10px] uppercase tracking-[0.08em] text-ink-3">{t('stayvoice.heard')}</span>“{heard}”
        </div>
      ) : null}
      {message ? (
        <div className="mt-2 rounded-lg border border-stamp/30 bg-stamp-tint px-3 py-2 text-[12.5px] text-stamp-2" role="alert">
          <span className="inline-flex items-start gap-1.5">
            <Icon name="alert" size={13} className="mt-0.5 shrink-0" /> {message}
          </span>
        </div>
      ) : null}
      <p className="mt-1.5 mt-1 text-[11px] text-ink-3">{t('stayvoice.privacy')}</p>
    </div>
  );
}
