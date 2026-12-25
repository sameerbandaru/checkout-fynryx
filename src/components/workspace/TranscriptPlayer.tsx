'use client';

import React from 'react';
import type { TranscriptWord } from '@/lib/engine/types';
import { Icon, langClass } from '../ui';
import { useI18n } from '@/lib/i18n';

function fmtTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const s = sec;
  const m = Math.floor(s / 60);
  const r = Math.floor(s % 60);
  return `${m}:${String(r).padStart(2, '0')}`;
}

/**
 * Plays the original recording and highlights the exact words that support a claim.
 * The quote range is highlighted in the transcript; clicking any word seeks to it.
 */
export function TranscriptPlayer({
  sessionId,
  evidenceId,
  words,
  transcript,
  transcriptTranslation,
  language,
  startSec,
  endSec,
}: {
  sessionId: string;
  evidenceId: string;
  words: TranscriptWord[];
  transcript: string;
  transcriptTranslation?: string;
  language?: string;
  startSec?: number | null;
  endSec?: number | null;
}) {
  const { t } = useI18n();
  const audioRef = React.useRef<HTMLAudioElement | null>(null);
  const stopAtRef = React.useRef<number | null>(null);
  const [playing, setPlaying] = React.useState(false);
  const [time, setTime] = React.useState(0);
  const [duration, setDuration] = React.useState(0);
  const [audioError, setAudioError] = React.useState(false);
  const [showTranslation, setShowTranslation] = React.useState(false);

  const src = `/api/sessions/${sessionId}/media/${evidenceId}`;
  const hasRange = typeof startSec === 'number' && typeof endSec === 'number' && endSec > startSec;
  const isEnglish = !language || language.startsWith('en');

  React.useEffect(() => {
    setAudioError(false);
    setPlaying(false);
    setTime(0);
    stopAtRef.current = null;
  }, [evidenceId]);

  function onTimeUpdate() {
    const a = audioRef.current;
    if (!a) return;
    setTime(a.currentTime);
    if (stopAtRef.current !== null && a.currentTime >= stopAtRef.current) {
      a.pause();
      stopAtRef.current = null;
    }
  }

  function toggle() {
    const a = audioRef.current;
    if (!a) return;
    stopAtRef.current = null;
    if (a.paused) {
      void a.play().catch(() => setAudioError(true));
    } else {
      a.pause();
    }
  }

  function playQuote() {
    const a = audioRef.current;
    if (!a || !hasRange) return;
    try {
      a.currentTime = Math.max(0, (startSec as number) - 0.15);
      stopAtRef.current = (endSec as number) + 0.45;
      void a.play().catch(() => setAudioError(true));
    } catch {
      setAudioError(true);
    }
  }

  function seekTo(sec: number) {
    const a = audioRef.current;
    if (!a || !Number.isFinite(sec)) return;
    try {
      a.currentTime = Math.max(0, sec);
      setTime(a.currentTime);
    } catch {
      // ignore
    }
  }

  const rangeStart = hasRange ? (startSec as number) : null;
  const rangeEnd = hasRange ? (endSec as number) : null;
  // Some WAV files report Infinity until fully buffered; fall back to the last word timestamp.
  const lastWordEnd = words.reduce((m, w) => (typeof w.end === 'number' && w.end > m ? w.end : m), 0);
  const effectiveDuration = Number.isFinite(duration) && duration > 0 ? duration : Math.max(endSec ?? 0, lastWordEnd);

  return (
    <div className="rounded-xl border border-rule bg-white overflow-hidden">
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onTimeUpdate={onTimeUpdate}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          stopAtRef.current = null;
        }}
        onError={() => setAudioError(true)}
      />

      {/* Controls */}
      <div className="flex items-center gap-2 border-b border-rule bg-surface-2/70 px-3 py-2.5">
        <button
          type="button"
          onClick={toggle}
          disabled={audioError}
          aria-label={playing ? t('player.pauseRecording') : t('player.playRecording')}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-ink text-paper hover:bg-exit-2 disabled:opacity-40"
        >
          <Icon name={playing ? 'pause' : 'play'} size={18} />
        </button>
        <div className="min-w-0 flex-1 px-1">
          <div
            role="slider"
            aria-label={t('player.audioPosition')}
            aria-valuemin={0}
            aria-valuemax={Math.round(effectiveDuration)}
            aria-valuenow={Math.round(time)}
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight') seekTo(time + 1);
              if (e.key === 'ArrowLeft') seekTo(time - 1);
            }}
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
              seekTo(ratio * (effectiveDuration || 1));
            }}
            className="relative h-6 cursor-pointer"
          >
            <div className="absolute left-0 right-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-rule" />
            {hasRange && effectiveDuration > 0 ? (
              <div
                className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-amber/70"
                style={{ left: `${(rangeStart! / effectiveDuration) * 100}%`, width: `${Math.max(0.5, ((rangeEnd! - rangeStart!) / effectiveDuration) * 100)}%` }}
              />
            ) : null}
            <div className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-ink" style={{ left: `${effectiveDuration ? (time / effectiveDuration) * 100 : 0}%` }} />
          </div>
          <div className="mt-0.5 flex items-center justify-between font-mono text-[10.5px] text-ink-3">
            <span>{fmtTime(time)} / {fmtTime(effectiveDuration)}</span>
            {hasRange ? (
              <span className="text-amber">{t('player.claimAt', { a: fmtTime(rangeStart!), b: fmtTime(rangeEnd!) })}</span>
            ) : (
              <span>{t('player.wholeRecording')}</span>
            )}
          </div>
        </div>
        {hasRange ? (
          <button
            type="button"
            onClick={playQuote}
            disabled={audioError}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-amber/40 bg-amber-tint px-2.5 text-[12.5px] font-medium text-amber hover:border-amber disabled:opacity-40"
          >
            <Icon name="play" size={13} />
            {t('player.playClaim')}
          </button>
        ) : null}
      </div>

      {audioError ? (
        <div className="border-b border-rule bg-amber-tint/60 px-3 py-2 text-[12.5px] text-amber">
          {t('player.audioUnavailable')}
        </div>
      ) : null}

      {/* Transcript */}
      <div className="px-4 py-3.5">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-ink-3">
            {showTranslation ? t('player.translation') : t('player.transcriptOriginal')}
          </span>
          {!isEnglish && transcriptTranslation ? (
            <div className="inline-flex rounded-lg border border-rule bg-surface-2 p-0.5 text-[12px]">
              <button type="button" onClick={() => setShowTranslation(false)} className={`rounded-md px-2 py-1 ${!showTranslation ? 'bg-white font-medium text-ink shadow-sm' : 'text-ink-2'}`}>
                {t('player.original')}
              </button>
              <button type="button" onClick={() => setShowTranslation(true)} className={`rounded-md px-2 py-1 ${showTranslation ? 'bg-white font-medium text-ink shadow-sm' : 'text-ink-2'}`}>
                {t('player.english')}
              </button>
            </div>
          ) : null}
        </div>

        {showTranslation && transcriptTranslation ? (
          <p className="text-[15px] leading-relaxed text-ink">{transcriptTranslation}</p>
        ) : words.length > 0 ? (
          <p className={`text-[16px] leading-[1.9] text-ink-2 ${langClass(language)}`} lang={language?.startsWith('te') ? 'te' : language?.startsWith('hi') ? 'hi' : undefined}>
            {words.map((w, i) => {
              const active = w.start !== null && w.end !== null && time >= w.start && time < w.end && playing;
              const inRange = rangeStart !== null && w.start !== null && w.end !== null && w.start >= rangeStart - 0.08 && w.end <= rangeEnd! + 0.08;
              return (
                <React.Fragment key={i}>
                  <button
                    type="button"
                    onClick={() => {
                      if (w.start !== null) {
                        stopAtRef.current = null;
                        seekTo(w.start);
                        const a = audioRef.current;
                        if (a && !audioError) void a.play().catch(() => setAudioError(true));
                      }
                    }}
                    title={w.start !== null ? t('player.jumpTo', { t: fmtTime(w.start) }) : undefined}
                    className={`rounded px-0.5 text-left transition-colors ${
                      active
                        ? 'bg-ink text-paper'
                        : inRange
                          ? 'bg-amber-tint text-ink underline decoration-amber/70 decoration-2 underline-offset-[5px]'
                          : 'hover:bg-surface-2'
                    }`}
                  >
                    {w.text}
                  </button>{' '}
                </React.Fragment>
              );
            })}
          </p>
        ) : (
          <p className="text-[15px] leading-relaxed text-ink">{transcript}</p>
        )}

        {!showTranslation && !isEnglish && transcriptTranslation ? (
          <details className="mt-3 text-[13.5px] text-ink-2">
            <summary className="cursor-pointer font-medium text-carbon">{t('player.showTranslation')}</summary>
            <p className="mt-2 leading-relaxed">{transcriptTranslation}</p>
          </details>
        ) : null}
      </div>
    </div>
  );
}
