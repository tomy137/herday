// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../../api/client';
import { apiErrorDetail } from '../../lib/space';
import { MAX_PERIOD_DAYS, periodEndDate, periodErrorKey } from '../../lib/cycles';
import { formatDate, parseDate, today } from '../../lib/date-utils';
import { openDatePicker } from '../../lib/date-input';
import BottomSheet from '../ui/BottomSheet';
import { useToast } from '../ui/Toast';
import type { PeriodRef } from './PeriodEndSheet';

/** `isNew`: never logged; its start is then a suggestion (the estimate) or empty. */
export type PeriodTarget = PeriodRef & { isNew?: boolean };

interface Props {
  /** The period to correct or add; null = closed. */
  period: PeriodTarget | null;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}

const earliest = (a: string, b: string) => (a < b ? a : b);
const fieldClass =
  'rounded-[10px] border-[0.5px] border-warm-300 bg-warm-50 px-3.5 py-3 text-[16px] text-ink outline-none transition-colors focus:border-ink';

/** First and last day of any period, logged or not (either partner). */
export default function PeriodSheet({ period, onClose, onSaved }: Props) {
  const { t, i18n } = useTranslation('calendar');
  const { t: tCommon } = useTranslation('common');
  const { showToast } = useToast();
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!period) return;
    setStart(period.start_date);
    setEnd(period.period_known ? periodEndDate(period.start_date, period.period_duration!) : '');
    setError(null);
  }, [period]);

  const save = async () => {
    if (!period) return;
    setSaving(true);
    setError(null);
    try {
      const dates = { start_date: start, end_date: end || null };
      await (period.isNew ? api.cycles.addPeriod(dates) : api.cycles.updatePeriod(period.start_date, dates));
      showToast(t('history.edit.saved'));
      onClose();
      await onSaved();
    } catch (err) {
      const key = periodErrorKey(apiErrorDetail(err));
      setError(key ? tCommon(`period_end.${key}`, { count: MAX_PERIOD_DAYS }) : tCommon('error'));
    } finally {
      setSaving(false);
    }
  };

  const presumedEnd = period && start
    ? parseDate(periodEndDate(start, period.period_known ? 5 : period.period_duration ?? 5))
        .toLocaleDateString(i18n.language, { day: 'numeric', month: 'long' })
    : '';

  return (
    <BottomSheet open={period !== null} onClose={onClose} title={t(period?.isNew ? 'history.edit.title_new' : 'history.edit.title')}>
      {period && (
        <div className="flex flex-col gap-3 pb-4">
          <label htmlFor="period-start" className="text-[14px] font-medium text-ink">{t('history.edit.start')}</label>
          <input
            id="period-start"
            type="date"
            value={start}
            max={formatDate(today())}
            onChange={(e) => setStart(e.target.value)}
            onClick={openDatePicker}
            className={fieldClass}
          />
          {period.isNew && period.start_date && (
            <p className="text-[12.5px] leading-snug text-warm-500">{t('history.edit.start_estimated')}</p>
          )}
          <label htmlFor="period-end" className="mt-1 text-[14px] font-medium text-ink">{t('history.edit.end')}</label>
          <input
            id="period-end"
            type="date"
            value={end}
            min={start || undefined}
            max={start ? earliest(formatDate(today()), periodEndDate(start, MAX_PERIOD_DAYS)) : formatDate(today())}
            onChange={(e) => setEnd(e.target.value)}
            onClick={openDatePicker}
            aria-describedby="period-end-hint"
            className={fieldClass}
          />
          <div id="period-end-hint" className="flex items-center justify-between gap-3 text-[12.5px] leading-snug text-warm-500">
            <span>{end || !start ? '' : t('history.edit.end_presumed', { date: presumedEnd })}</span>
            {end && (
              <button type="button" onClick={() => setEnd('')} className="min-h-[36px] flex-none text-[13px] text-ink-soft underline">
                {tCommon('period_end.clear')}
              </button>
            )}
          </div>
          {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
          <button
            type="button"
            onClick={save}
            disabled={saving || !start}
            className="min-h-[48px] rounded-[10px] bg-ink px-5 text-[14px] font-medium text-warm-50 disabled:opacity-50"
          >
            {tCommon('actions.confirm')}
          </button>
          <p className="text-[12.5px] leading-snug text-warm-500">{t('history.edit.effect')}</p>
        </div>
      )}
    </BottomSheet>
  );
}
