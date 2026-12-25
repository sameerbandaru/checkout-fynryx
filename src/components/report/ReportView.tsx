'use client';

import React from 'react';
import type { OfferId } from '@/lib/engine/types';
import type { ReportModel } from '@/lib/client/report';
import { formatDateShort } from '@/lib/engine/dates';
import { formatINR } from '@/lib/engine/money';
import { Badge, Icon, Money, Stamp, langClass } from '../ui';

const BASIS_LABEL: Record<string, string> = {
  written: 'Written agreement',
  promise: 'Spoken promise',
  listing: 'Listing',
  message: 'Operator message',
  revision: 'Revised written offer',
  user: 'Your assumption',
};

function refText(c: { page?: number | null; startSec?: number | null; endSec?: number | null; sourceKind: string }): string {
  if (c.sourceKind === 'voice' && c.startSec != null) {
    const s = Math.floor(c.startSec);
    const e = Math.floor(c.endSec ?? c.startSec);
    return `audio ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}–${Math.floor(e / 60)}:${String(e % 60).padStart(2, '0')}`;
  }
  if (c.page) return `page ${c.page}`;
  return c.sourceKind;
}

export function ReportView({ report }: { report: ReportModel }) {
  const { comparison: c } = report;
  const name = (id: OfferId) => report.offers[id].name;
  const statusLabel =
    c.status === 'unresolved' ? 'Unresolved — no winner yet' : c.status === 'winner' ? 'Decided' : c.status === 'tie' ? 'Exact tie' : 'Cannot compare yet';
  const statusTone = c.status === 'unresolved' ? 'stamp' : c.status === 'winner' ? 'exit' : 'amber';

  return (
    <article className="mx-auto max-w-4xl bg-surface text-ink print:max-w-none">
      {/* Header */}
      <header className="border-b-2 border-ink px-6 pb-5 pt-7 sm:px-10 print:px-0">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-display text-[24px] font-bold tracking-[0.06em]">CHECKOUT</span>
              <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-3">by Fynryx</span>
            </div>
            <h1 className="mt-2 font-display text-[30px] font-semibold leading-tight sm:text-[36px]">Which PG costs less to leave?</h1>
            <p className="mt-1 font-mono text-[12px] text-ink-2">
              {formatDateShort(report.stay.checkIn)} → {formatDateShort(report.stay.checkOut)} · {report.stay.duration}
              {report.stay.city ? ` · ${report.stay.city}` : ''}
            </p>
          </div>
          <div className="flex flex-col items-end gap-1.5">
            <Stamp tone={statusTone as 'stamp' | 'exit' | 'amber'}>{statusLabel}</Stamp>
            <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-3">
              Version {report.version} · engine {report.engineVersion}
            </span>
            {report.isSample ? <Badge tone="amber">Synthetic sample</Badge> : null}
          </div>
        </div>
        {report.mode === 'share' ? (
          <div className="mt-3 rounded-lg border border-carbon/30 bg-carbon-tint px-3 py-2 text-[12.5px] text-carbon-2">
            This is a read-only shared snapshot created on {new Date(report.generatedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}. It excludes raw recordings, personal details and private links.
          </div>
        ) : null}
      </header>

      <div className="space-y-7 px-6 py-6 sm:px-10 print:px-0">
        {/* Decision */}
        <section>
          <SectionTitle n="1" title="The decision" />
          <p className="mt-2 text-[16px] leading-relaxed text-ink">{c.summary}</p>
          <div className="mt-3 overflow-hidden rounded-xl border border-rule">
            <table className="w-full border-collapse text-[13.5px]">
              <thead>
                <tr className="border-b border-rule bg-surface-2 text-left font-mono text-[10px] uppercase tracking-[0.08em] text-ink-3">
                  <th className="px-3 py-2 font-medium">Reading of the evidence</th>
                  <th className="px-3 py-2 text-right font-medium">{name('A')}</th>
                  <th className="px-3 py-2 text-right font-medium">{name('B')}</th>
                  <th className="px-3 py-2 font-medium">Cheaper</th>
                </tr>
              </thead>
              <tbody>
                {c.pairs.map((p) => (
                  <tr key={p.key} className="border-b border-rule/70 last:border-0">
                    <td className="px-3 py-2.5">{p.label}</td>
                    <td className="tnum px-3 py-2.5 text-right"><Money paise={p.aNetPaise} /></td>
                    <td className="tnum px-3 py-2.5 text-right"><Money paise={p.bNetPaise} /></td>
                    <td className="px-3 py-2.5 font-medium">
                      {p.winner === null
                        ? 'Can’t compare'
                        : p.winner === 'tie'
                          ? 'Exact tie'
                          : `${name(p.winner)} by ${formatINR(p.marginPaise ?? 0)}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {c.decisive ? (
            <div className="mt-3 rounded-xl border border-ink/15 bg-surface-2 px-4 py-3 text-[13.5px] leading-relaxed">
              <strong>The number that decides it: {formatINR(c.decisive.thresholdPaise)}.</strong> {c.decisive.explanation}
            </div>
          ) : c.noQuestionReason ? (
            <div className="mt-3 rounded-xl border border-exit/25 bg-exit-tint/50 px-4 py-3 text-[13.5px] leading-relaxed text-ink">
              <strong>No clarification needed:</strong> {c.noQuestionReason}
            </div>
          ) : null}
        </section>

        {/* Itemised costs */}
        <section>
          <SectionTitle n="2" title="Itemised cost for this stay" />
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            {(['A', 'B'] as const).map((id) => (
              <div key={id} className="break-inside-avoid rounded-xl border border-rule p-3.5">
                <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-2">PG {id} · {name(id)}</div>
                {c.offers[id].warnings.map((w) => (
                  <div key={w} className="mt-1.5 rounded bg-amber-tint px-2 py-1 text-[12px] text-amber">{w}</div>
                ))}
                {c.offers[id].scenarios.map((s) => (
                  <div key={s.key} className="mt-2.5 border-t border-rule/70 pt-2.5 first:border-0 first:pt-0">
                    <div className="mb-1 text-[12px] text-ink-3">{s.label}</div>
                    <div className="space-y-1 text-[13.5px]">
                      <Row label={`Rent · ${s.resolved.rent ? `${c.stayMath.wholeMonths} × ${formatINR(s.resolved.rent.amountPaise)}` : 'not stated'}`} value={s.cost.rentPaise} />
                      <Row label="Other charges" value={s.cost.feesPaise} />
                      <Row label="Deposit deduction" value={s.cost.deductionPaise} />
                      <div className="flex items-baseline border-t border-ink/60 pt-1.5 font-semibold">
                        <span>Net cost to leave</span>
                        <span className="leader" />
                        <span className="font-display text-[19px]"><Money paise={s.cost.netPaise} /></span>
                      </div>
                      <div className="flex justify-between text-[12px] text-ink-3">
                        <span>Deposit returned <Money paise={s.cost.depositReturnPaise} /></span>
                        <span>Cash due at move-in <Money paise={s.cost.upfrontPaise} /></span>
                      </div>
                      {s.cost.missing.length > 0 && s.cost.netPaise === null ? (
                        <div className="rounded bg-amber-tint px-2 py-1 text-[12px] text-amber">{s.cost.missing[0].reason}</div>
                      ) : null}
                      {s.cost.notes.map((n) => (
                        <div key={n} className="text-[12px] leading-snug text-ink-3">• {n}</div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </div>
          <p className="mt-2 text-[12px] leading-relaxed text-ink-3">
            Refundable deposits are excluded from cost; only deductions or forfeitures are counted. Check-out is exclusive.
          </p>
        </section>

        {/* Findings */}
        {report.findings.filter((f) => f.status !== 'agree').length > 0 ? (
          <section>
            <SectionTitle n="3" title="Contradictions and gaps in the evidence" />
            <div className="mt-3 space-y-2">
              {report.findings
                .filter((f) => f.status !== 'agree')
                .map((f) => (
                  <div key={f.id} className={`break-inside-avoid rounded-xl border px-3.5 py-3 ${f.status === 'conflict' ? 'border-stamp/30 bg-stamp-tint/40' : 'border-amber/30 bg-amber-tint/40'}`}>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={f.status === 'conflict' ? 'stamp' : 'amber'}>{f.status}</Badge>
                      <span className="text-[13px] font-medium text-ink">PG {f.offerId} · {name(f.offerId)} · {f.term.replace(/_/g, ' ')}</span>
                      {f.prism ? (
                        <span className="font-mono text-[10px] uppercase tracking-[0.06em] text-ink-3">
                          Prism: {f.prism.choice} {Math.round((f.prism.probabilities[f.prism.choice] ?? 0) * 100)}% (signal, not proof)
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-2">{f.explanation}</p>
                  </div>
                ))}
            </div>
          </section>
        ) : null}

        {/* Evidence */}
        <section>
          <SectionTitle n="4" title="Evidence references" />
          {report.evidence.length === 0 ? (
            <p className="mt-2 text-[13.5px] text-ink-3">Shared snapshots list the claims below without the original recordings or files.</p>
          ) : null}
          <div className="mt-3 space-y-4">
            {(['A', 'B'] as const).map((offerId) => {
              const evs = report.evidence.filter((e) => e.offerId === offerId);
              const claims = report.claims.filter((cl) => cl.offerId === offerId);
              if (evs.length === 0 && claims.length === 0) return null;
              return (
                <div key={offerId} className="break-inside-avoid">
                  <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-2">PG {offerId} · {name(offerId)}</div>
                  {evs.map((e) => (
                    <div key={e.id} className="mt-2 rounded-xl border border-rule p-3.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[14px] font-medium">{e.title}</span>
                        <Badge tone={e.kind === 'voice' ? 'carbon' : e.kind === 'document' ? 'exit' : 'neutral'}>{e.kind === 'voice' ? 'Voice note' : e.kind === 'document' ? (e.sourceKind === 'revised_offer' ? 'Revised written offer' : 'Document') : 'Text'}</Badge>
                        {e.language && !e.language.startsWith('en') ? <Badge tone="neutral">{e.language === 'te-IN' ? 'Telugu' : e.language === 'hi-IN' ? 'Hindi' : e.language}</Badge> : null}
                        {e.synthetic ? <Badge tone="amber">Synthetic</Badge> : null}
                        <span className="font-mono text-[10px] uppercase tracking-[0.06em] text-ink-3">{e.processing}</span>
                      </div>
                      {e.transcript ? (
                        <div className="mt-2 text-[13px] leading-relaxed text-ink-2">
                          <span className={`${e.language?.startsWith('te') ? 'font-telugu' : e.language?.startsWith('hi') ? 'font-devanagari' : ''}`}>“{e.transcript}”</span>
                          {e.transcriptTranslation && e.transcriptTranslation !== e.transcript ? (
                            <div className="mt-1 text-[12.5px] text-ink-3">English: {e.transcriptTranslation}</div>
                          ) : null}
                        </div>
                      ) : e.text ? (
                        <div className="mt-2 whitespace-pre-wrap text-[12.5px] leading-relaxed text-ink-2">“{e.text.slice(0, 900)}{e.text.length > 900 ? '…' : ''}”</div>
                      ) : null}
                      <ul className="mt-2.5 space-y-1.5">
                        {claims
                          .filter((cl) => cl.basis !== 'user' && (cl.evidenceId ? cl.evidenceId === e.id : true))
                          .map((cl) => (
                            <ClaimLine key={cl.id} cl={cl} />
                          ))}
                      </ul>
                    </div>
                  ))}
                  {evs.length === 0 && claims.filter((cl) => cl.basis !== 'user').length > 0 ? (
                    <div className="mt-2 rounded-xl border border-rule p-3.5">
                      <div className="text-[13px] font-medium">Claims and evidence references</div>
                      <ul className="mt-2 space-y-1.5">
                        {claims.filter((cl) => cl.basis !== 'user').map((cl) => (
                          <ClaimLine key={cl.id} cl={cl} />
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  {/* Claims entered by the user (no evidence file) */}
                  {claims.filter((cl) => cl.basis === 'user').length > 0 ? (
                    <div className="mt-2 rounded-xl border border-dashed border-rule-strong p-3.5">
                      <div className="text-[13px] font-medium">Entered by you (assumptions)</div>
                      <ul className="mt-1.5 space-y-1 text-[12.5px] text-ink-2">
                        {claims
                          .filter((cl) => cl.basis === 'user')
                          .map((cl) => (
                            <li key={cl.id}>
                              <span className="font-mono text-[10px] uppercase text-ink-3">{cl.term.replace(/_/g, ' ')}</span> — {cl.label}. <span className="text-ink-3">“{cl.quote}”</span>
                            </li>
                          ))}
                      </ul>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </section>

        {/* Revisions & replies */}
        {report.revisions.length > 0 ? (
          <section>
            <SectionTitle n="5" title="Revisions received" />
            <ul className="mt-2 space-y-1.5 text-[13.5px]">
              {report.revisions.map((r) => (
                <li key={r.id} className="flex flex-wrap items-baseline gap-x-2 rounded-lg border border-rule px-3 py-2">
                  <Badge tone={r.selected ? 'exit' : 'neutral'}>{r.selected ? 'In use' : 'Not applied'}</Badge>
                  <span className="font-medium">PG {r.offerId} · {name(r.offerId)}</span>
                  <span className="text-ink-2">{r.summary}</span>
                  <span className="text-ink-3">— scope: {r.scope?.checkIn && r.scope?.checkOut ? `${r.scope.checkIn} → ${r.scope.checkOut}` : r.scope?.maxMonths ? `up to ${r.scope.maxMonths} months` : 'stated in document'}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {report.mode === 'export' && report.replies.length > 0 ? (
          <section>
            <SectionTitle n="6" title="Replies from operators" />
            <ul className="mt-2 space-y-1.5 text-[13.5px]">
              {report.replies.map((r) => (
                <li key={r.id} className="rounded-lg border border-rule px-3 py-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={r.kind === 'vague' ? 'amber' : r.kind === 'revised_offer' ? 'exit' : r.kind === 'refusal' ? 'stamp' : 'carbon'}>{r.kind.replace('_', ' ')}</Badge>
                    <span className="font-medium">PG {r.offerId} · {name(r.offerId)}</span>
                    <span className="text-ink-3">— {r.channel === 'operator_link' ? 'via operator link' : 'added manually'}{r.stale ? ' · for a different stay (not applied)' : ''}</span>
                  </div>
                  <div className="mt-1 text-ink-2">“{r.text}”</div>
                  <div className="text-[12.5px] text-ink-3">{r.kindExplanation}</div>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {/* Assumptions + outstanding */}
        <section className="grid gap-4 md:grid-cols-2">
          <div>
            <SectionTitle n="7" title="Assumptions" />
            <ul className="mt-2 list-disc space-y-1 pl-5 text-[13px] leading-relaxed text-ink-2">
              {report.assumptions.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          </div>
          <div>
            <SectionTitle n="8" title="Outstanding questions" />
            <ul className="mt-2 list-disc space-y-1 pl-5 text-[13px] leading-relaxed text-ink-2">
              {report.outstandingQuestions.map((q) => (
                <li key={q}>{q}</li>
              ))}
            </ul>
          </div>
        </section>

        {/* History */}
        <section>
          <SectionTitle n="9" title={`Version history (report uses version ${report.version})`} />
          <ol className="mt-2 space-y-1 text-[12.5px] text-ink-2">
            {[...report.history].reverse().map((h, i) => (
              <li key={i} className="flex gap-2">
                <span className="w-8 shrink-0 font-mono text-[10.5px] text-ink-3">v{h.version}</span>
                <span className="flex-1">{h.summary}</span>
                <span className="shrink-0 font-mono text-[10px] text-ink-3">{new Date(h.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
              </li>
            ))}
          </ol>
        </section>

        <footer className="border-t border-rule pt-4 text-[11.5px] leading-relaxed text-ink-3">
          <p>{report.disclaimer}</p>
          <p className="mt-1.5">
            Generated {new Date(report.generatedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })} · CHECKOUT by Fynryx · v1.0.0 · engine {report.engineVersion} · {report.aiSummary.calls} Sarvam calls (est. ₹{report.aiSummary.estCostInr.toFixed(2)}). Money is calculated by deterministic code, not by a model.
          </p>
        </footer>
      </div>
    </article>
  );
}

function ClaimLine({ cl }: { cl: import('@/lib/client/report').ReportClaimRef }) {
  return (
    <li className="border-l-2 border-rule-strong pl-2.5 text-[12.5px] leading-snug">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <span className="font-mono text-[10px] uppercase tracking-[0.06em] text-ink-3">{cl.term.replace(/_/g, ' ')}</span>
        <span className="font-medium text-ink">{cl.label}</span>
        <span className="text-ink-3">— {BASIS_LABEL[cl.basis] ?? cl.basis} · {refText(cl)} · confidence {Math.round(cl.confidence * 100)}%</span>
      </div>
      <div className="text-ink-2">
        “<span className={langClass(cl.language)}>{cl.quote}</span>”
        {cl.quoteTranslation && cl.quoteTranslation !== cl.quote ? <span className="text-ink-3"> ({cl.quoteTranslation})</span> : null}
      </div>
    </li>
  );
}

function SectionTitle({ n, title }: { n: string | number; title: string }) {
  return (
    <h2 className="flex items-baseline gap-2 font-display text-[19px] font-semibold leading-tight">
      <span className="font-mono text-[11px] font-medium text-ink-3">{String(n).padStart(2, '0')}</span>
      {title}
    </h2>
  );
}

function Row({ label, value }: { label: string; value: number | null | undefined }) {
  return (
    <div className="flex items-baseline">
      <span className="text-ink-2">{label}</span>
      <span className="leader" />
      <span>{value === null || value === undefined ? <span className="font-mono text-[11px] text-amber">not stated</span> : <Money paise={value} />}</span>
    </div>
  );
}

export { Icon };
