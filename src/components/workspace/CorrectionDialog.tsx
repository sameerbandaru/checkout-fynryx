'use client';

import React from 'react';
import type { OfferId, TermKey } from '@/lib/engine/types';
import type { SessionViewData } from '@/lib/client/types';
import { Button, Field, Icon, Select, Sheet, inputClass } from '../ui';
import { ApiError, apiFetch, jsonBody } from '@/lib/client/api';
import { useI18n } from '@/lib/i18n';
import type { TKey } from '@/lib/i18n';

export function CorrectionDialog({
  view,
  target,
  onClose,
  onUpdated,
  onToast,
}: {
  view: SessionViewData;
  target: { offerId: OfferId; term: TermKey } | null;
  onClose: () => void;
  onUpdated: (v: SessionViewData) => void;
  onToast: (text: string, tone?: 'info' | 'error' | 'success') => void;
}) {
  const { t } = useI18n();
  const { session } = view;
  const [amount, setAmount] = React.useState('');
  const [months, setMonths] = React.useState('');
  const [days, setDays] = React.useState('');
  const [ruleKind, setRuleKind] = React.useState('none');
  const [ruleMonths, setRuleMonths] = React.useState('6');
  const [ruleAmount, setRuleAmount] = React.useState('');
  const [note, setNote] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!target) return;
    setError(null);
    setNote('');
    const resolution = session.resolutions[target.offerId]?.[target.term];
    const primaryId = resolution ?? view.comparison.offers[target.offerId].scenarios[0]?.basisByTerm[target.term]?.claimId;
    const claim = session.claims.find((c) => c.id === primaryId);
    const v = claim?.value;
    setAmount(v?.kind === 'money' || v?.kind === 'deposit' ? String(v.amountPaise / 100) : '');
    setMonths(v?.kind === 'months' ? String(v.months) : '');
    setDays(v?.kind === 'days' ? String(v.days) : '');
    if (v?.kind === 'deduction_rule') {
      setRuleKind(v.rule.kind);
      if (v.rule.kind === 'full_deposit_before_months' || v.rule.kind === 'fixed_before_months' || v.rule.kind === 'unknown_before_months') {
        setRuleMonths(String(v.rule.months));
      }
      if (v.rule.kind === 'fixed_before_months') setRuleAmount(String(v.rule.amountPaise / 100));
    } else {
      setRuleKind('none');
      setRuleMonths('6');
      setRuleAmount('');
    }
  }, [target, session, view.comparison]);

  if (!target) return null;
  const offer = session.offers[target.offerId];
  const resolution = session.resolutions[target.offerId]?.[target.term];

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!target) return;
    setError(null);
    setBusy(true);
    try {
      let payload: Record<string, unknown>;
      if (target.term === 'other_fees') {
        payload = { action: 'assume-no-other-fees', offerId: target.offerId, term: 'other_fees' };
      } else if (target.term === 'rent' || target.term === 'deposit') {
        payload = { action: 'correct', offerId: target.offerId, term: target.term, amountRupees: amount, note };
      } else if (target.term === 'minimum_stay') {
        payload = { action: 'correct', offerId: target.offerId, term: target.term, months: Number(months), note };
      } else if (target.term === 'notice_period') {
        payload = { action: 'correct', offerId: target.offerId, term: target.term, days: Number(days), note };
      } else {
        payload = { action: 'correct', offerId: target.offerId, term: target.term, ruleKind, months: Number(ruleMonths), amountRupees: ruleAmount, note };
      }
      const next = await apiFetch<SessionViewData>(`/api/sessions/${session.id}/claims`, { method: 'POST', ...jsonBody(payload) });
      onUpdated(next);
      onToast(`${t('corr.saved')} ${next.comparison.summary}`, 'success');
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('corr.error'));
    } finally {
      setBusy(false);
    }
  }

  async function revert() {
    if (!target) return;
    setBusy(true);
    setError(null);
    try {
      const next = await apiFetch<SessionViewData>(`/api/sessions/${session.id}/claims`, {
        method: 'POST',
        ...jsonBody({ action: 'revert', offerId: target.offerId, term: target.term }),
      });
      onUpdated(next);
      onToast(`${t('corr.reverted')} ${next.comparison.summary}`);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('corr.revertError'));
    } finally {
      setBusy(false);
    }
  }

  const needsMonths = ruleKind === 'full_deposit_before_months' || ruleKind === 'fixed_before_months' || ruleKind === 'unknown_before_months';

  return (
    <Sheet
      open={!!target}
      onClose={onClose}
      width="max-w-lg"
      side="bottom"
      title={
        <div>
          <div className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-ink-3">
            PG {target.offerId} · {offer.name}
          </div>
          <div className="font-display text-[21px] font-semibold leading-tight">{t('corr.title', { term: t(`term.${target.term}` as TKey) })}</div>
        </div>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        <div className="flex gap-2.5 rounded-lg border border-amber/30 bg-amber-tint/60 px-3 py-2.5 text-[13px] leading-relaxed text-amber">
          <Icon name="info" size={16} className="mt-0.5 shrink-0" />
          <span>
            {t('corr.warn')} <strong>{t('corr.warnStrong')}</strong> {t('corr.warn2')}
          </span>
        </div>

        {target.term === 'rent' || target.term === 'deposit' ? (
          <Field label={target.term === 'rent' ? t('corr.rentLabel') : t('corr.depositLabel')} htmlFor="amt">
            <input id="amt" inputMode="numeric" required value={amount} onChange={(e) => setAmount(e.target.value)} className={inputClass} placeholder={target.term === 'rent' ? '8000' : '10000'} />
          </Field>
        ) : null}

        {target.term === 'minimum_stay' ? (
          <Field label={t('corr.minMonths')} htmlFor="mo">
            <input id="mo" inputMode="numeric" required value={months} onChange={(e) => setMonths(e.target.value)} className={inputClass} placeholder="6" />
          </Field>
        ) : null}

        {target.term === 'notice_period' ? (
          <Field label={t('corr.noticeDays')} htmlFor="dy">
            <input id="dy" inputMode="numeric" required value={days} onChange={(e) => setDays(e.target.value)} className={inputClass} placeholder="30" />
          </Field>
        ) : null}

        {target.term === 'early_exit_deduction' ? (
          <>
            <Field label={t('corr.ruleLabel')} htmlFor="rk">
              <Select id="rk" value={ruleKind} onChange={(e) => setRuleKind(e.target.value)}>
                <option value="none">{t('add.manual.ruleNone')}</option>
                <option value="full_deposit_before_months">{t('add.manual.ruleFull')}</option>
                <option value="fixed_before_months">{t('add.manual.ruleFixed')}</option>
                <option value="unknown_before_months">{t('add.manual.ruleUnknownBefore')}</option>
                <option value="unknown">{t('add.manual.ruleUnknown')}</option>
              </Select>
            </Field>
            {needsMonths ? (
              <Field label={t('corr.lockMonths')} htmlFor="rm">
                <input id="rm" inputMode="numeric" required value={ruleMonths} onChange={(e) => setRuleMonths(e.target.value)} className={inputClass} placeholder="6" />
              </Field>
            ) : null}
            {ruleKind === 'fixed_before_months' ? (
              <Field label={t('corr.deductAmount')} htmlFor="ra">
                <input id="ra" inputMode="numeric" required value={ruleAmount} onChange={(e) => setRuleAmount(e.target.value)} className={inputClass} placeholder="2500" />
              </Field>
            ) : null}
          </>
        ) : null}

        {target.term === 'other_fees' ? (
          <div className="rounded-lg border border-rule bg-surface-2 px-3.5 py-3 text-[14px] text-ink-2">
            {t('corr.noFeesConfirm')} <strong>{t('corr.noFeesStrong')}</strong> {t('corr.noFeesConfirm2')}
          </div>
        ) : null}

        <Field label={t('corr.noteLabel')} hint={t('corr.noteHint')} htmlFor="note">
          <input id="note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} className={inputClass} placeholder={t('corr.notePlaceholder')} />
        </Field>

        {error ? (
          <div className="rounded-lg border border-stamp/30 bg-stamp-tint px-3 py-2.5 text-sm text-stamp-2" role="alert">
            {error}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div>
            {resolution ? (
              <Button type="button" variant="ghost" size="sm" icon="rotate" onClick={revert} loading={busy}>
                {t('corr.revert')}
              </Button>
            ) : null}
          </div>
          <div className="flex gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              {t('corr.cancel')}
            </Button>
            <Button type="submit" variant="primary" loading={busy} icon="check">
              {t('corr.save')}
            </Button>
          </div>
        </div>
      </form>
    </Sheet>
  );
}
