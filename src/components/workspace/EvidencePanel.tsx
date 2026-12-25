'use client';

import React from 'react';
import type { OfferId, TermKey } from '@/lib/engine/types';
import type { SessionViewData } from '@/lib/client/types';
import { formatDateShort } from '@/lib/engine/dates';

function localDay(isoTimestamp: string): string {
  const d = new Date(isoTimestamp);
  if (Number.isNaN(d.getTime())) return formatDateShort(isoTimestamp.slice(0, 10));
  const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return formatDateShort(iso);
}
import { ApiError, apiFetch } from '@/lib/client/api';
import { Badge, Button, Card, Eyebrow, Icon } from '../ui';
import type { DrawerTarget } from './EvidenceDrawer';

export function EvidencePanel({
  view,
  onOpenEvidence,
  onAddEvidence,
  onUpdated,
  onToast,
}: {
  view: SessionViewData;
  onOpenEvidence: (t: DrawerTarget) => void;
  onAddEvidence: (offerId: OfferId) => void;
  onUpdated: (v: SessionViewData) => void;
  onToast: (text: string, tone?: 'info' | 'error' | 'success') => void;
}) {
  const { session } = view;
  const [removing, setRemoving] = React.useState<string | null>(null);

  async function remove(evidenceId: string, title: string) {
    if (!window.confirm(`Remove “${title}” and the terms extracted from it? You can add it again later.`)) return;
    setRemoving(evidenceId);
    try {
      const next = await apiFetch<SessionViewData>(`/api/sessions/${session.id}/evidence/${evidenceId}`, { method: 'DELETE' });
      onUpdated(next);
      onToast('Evidence removed. The comparison has been recalculated.', 'info');
    } catch (e) {
      onToast(e instanceof ApiError ? e.message : 'Could not remove this evidence.', 'error');
    } finally {
      setRemoving(null);
    }
  }

  return (
    <section id="evidence" aria-labelledby="evidence-title">
      <Card className="p-4 sm:p-5">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <Eyebrow>Evidence on record</Eyebrow>
            <h2 id="evidence-title" className="mt-1 font-display text-[22px] font-semibold leading-tight">
              {session.evidence.length} source{session.evidence.length === 1 ? '' : 's'} · {session.claims.filter((c) => c.active).length} terms extracted
            </h2>
          </div>
          <div className="flex gap-2">
            <Button size="sm" variant="secondary" icon="plus" onClick={() => onAddEvidence('A')}>
              Add for PG A
            </Button>
            <Button size="sm" variant="secondary" icon="plus" onClick={() => onAddEvidence('B')}>
              Add for PG B
            </Button>
          </div>
        </div>

        {session.evidence.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-rule-strong bg-surface-2/50 px-4 py-8 text-center">
            <p className="text-[15px] text-ink-2">No evidence yet. Paste a listing, upload the operator’s voice note, or add a photo of the agreement.</p>
          </div>
        ) : (
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {(['A', 'B'] as const).map((offerId) => {
              const items = session.evidence.filter((e) => e.offerId === offerId);
              if (items.length === 0) return null;
              return (
                <div key={offerId} className="space-y-2">
                  <div className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-ink-3">PG {offerId} · {session.offers[offerId].name}</div>
                  {items.map((ev) => {
                    const claims = session.claims.filter((c) => c.evidenceId === ev.id);
                    const terms = [...new Set(claims.map((c) => c.term))];
                    const icon = ev.kind === 'voice' ? 'mic' : ev.kind === 'document' ? (ev.sourceKind === 'revised_offer' ? 'file-check' : 'doc') : 'text';
                    return (
                      <div key={ev.id} className="rounded-xl border border-rule bg-white p-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex min-w-0 items-start gap-2.5">
                            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-ink-2">
                              <Icon name={icon} size={16} />
                            </span>
                            <div className="min-w-0">
                              <div className="truncate text-[14px] font-medium text-ink">{ev.title}</div>
                              <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                                {ev.synthetic ? <Badge tone="amber">Synthetic</Badge> : null}
                                <Badge tone={ev.processing.mode === 'live' ? 'exit' : 'carbon'}>{ev.processing.mode === 'live' ? 'Live' : 'Saved real result'}</Badge>
                                {ev.sourceKind === 'revised_offer' ? <Badge tone="exit">Revision</Badge> : null}
                                {ev.qualityNote ? <Badge tone="amber" icon="alert">Blurry photo — verify</Badge> : null}
                                {ev.language && !ev.language.startsWith('en') ? <Badge tone="neutral">{ev.language === 'te-IN' ? 'Telugu' : ev.language === 'hi-IN' ? 'Hindi' : ev.language}</Badge> : null}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => remove(ev.id, ev.title)}
                            disabled={removing === ev.id}
                            aria-label={`Remove ${ev.title}`}
                            className="shrink-0 rounded-lg p-1.5 text-ink-3 hover:bg-stamp-tint hover:text-stamp disabled:opacity-40"
                          >
                            <Icon name="trash" size={15} />
                          </button>
                        </div>

                        {ev.transcript ? (
                          <p className="mt-2 line-clamp-2 text-[13px] leading-relaxed text-ink-2">
                            <span className={ev.language?.startsWith('te') ? 'font-telugu' : ev.language?.startsWith('hi') ? 'font-devanagari' : ''}>“{ev.transcript}”</span>
                          </p>
                        ) : ev.text ? (
                          <p className="mt-2 line-clamp-2 whitespace-pre-wrap text-[13px] leading-relaxed text-ink-2">“{ev.text}”</p>
                        ) : null}

                        <div className="mt-2 flex flex-wrap items-center gap-1">
                          {terms.slice(0, 6).map((t) => (
                            <button
                              key={t}
                              type="button"
                              onClick={() => {
                                const c = claims.find((x) => x.term === t);
                                onOpenEvidence({ offerId, term: t as TermKey, claimId: c?.id });
                              }}
                              className="rounded-md border border-rule bg-surface-2 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.06em] text-ink-2 hover:border-ink hover:text-ink"
                            >
                              {t.replace(/_/g, ' ')}
                            </button>
                          ))}
                        </div>

                        <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-rule/70 pt-2 font-mono text-[10px] uppercase tracking-[0.06em] text-ink-3">
                          <span>
                            {ev.processing.mode === 'cached'
                              ? `Saved extraction from a live run on ${localDay(ev.processing.processedAt)}`
                              : `Processed live ${localDay(ev.processing.processedAt)}`}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              const c = claims[0];
                              onOpenEvidence({ offerId, term: (c?.term ?? 'rent') as TermKey, claimId: c?.id });
                            }}
                            className="font-sans text-[12px] font-medium normal-case tracking-normal text-carbon underline underline-offset-2 hover:text-carbon-2"
                          >
                            Inspect
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        )}
        <p className="mt-3 text-[11.5px] leading-relaxed text-ink-3">
          “Live” means this request was processed by Sarvam just now. “Saved real result” means an identical file was processed live earlier and the provider’s extraction was reused (claim analysis still runs live). Sample files are synthetic and clearly labelled.
        </p>
      </Card>
    </section>
  );
}

export function HistoryPanel({ view }: { view: SessionViewData }) {
  const { session } = view;
  const entries = [...session.history].sort((a, b) => (a.at < b.at ? 1 : -1));
  return (
    <Card className="p-4 sm:p-5" as="section">
      <div className="flex items-center justify-between">
        <div>
          <Eyebrow>History</Eyebrow>
          <h2 className="mt-1 font-display text-[22px] font-semibold leading-tight">Every version is kept</h2>
        </div>
        <span className="stamp stamp-flat text-ink-3">v{session.version}</span>
      </div>
      <ol className="mt-3 space-y-0">
        {entries.map((h, i) => (
          <li key={h.id} className="relative flex gap-3 pb-3.5 last:pb-0">
            {i < entries.length - 1 ? <span className="absolute left-[7px] top-4 bottom-0 w-px bg-rule" aria-hidden="true" /> : null}
            <span className={`mt-1.5 h-[15px] w-[15px] shrink-0 rounded-full border-2 ${i === 0 ? 'border-ink bg-exit-tint' : 'border-rule-strong bg-surface'}`} aria-hidden="true" />
            <div className="min-w-0">
              <div className="text-[13.5px] leading-snug text-ink">{h.summary}</div>
              {h.detail ? <div className="mt-0.5 text-[12px] leading-snug text-ink-3">{h.detail}</div> : null}
              <div className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.08em] text-ink-3">
                v{h.version} · {new Date(h.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
              </div>
            </div>
          </li>
        ))}
      </ol>
      <p className="mt-2 text-[11.5px] leading-relaxed text-ink-3">Original evidence is never overwritten. Selecting a revised offer or correcting a term adds a version; you can switch back at any time.</p>
    </Card>
  );
}
