// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../../api/client';
import type { Cycle } from '../../api/client';
import { apiErrorDetail } from '../../lib/space';
import { MAX_PERIOD_DAYS, periodEndDate } from '../../lib/cycles';
import { formatDate, parseDate, today } from '../../lib/date-utils';
import { openDatePicker } from '../../lib/date-input';
import BottomSheet from '../ui/BottomSheet';
import { useToast } from '../ui/Toast';

export type PeriodRef = Pick<Cycle, 'start_date' | 'period_duration' | 'period_known'>;

interface Props {
  /** The period to edit; null = closed. */
  period: PeriodRef | null;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}

const earliest = (a: string, b: string) => (a < b ? a : b);

/** Enter, correct or clear the last day of a period (either partner). */
export default function PeriodEndSheet({ period, onClose, onSaved }: Props) {
  const { t, i18n } = useTranslation('common');
  const { showToast } = useToast();
  const [date, setDate] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!period) return;
    setDate(earliest(periodEndDate(period.start_date, period.period_duration ?? 5), formatDate(today())));
    setError(null);
  }, [period]);

  const save = async (end: string | null) => {
    if (!period) return;
    setSaving(true);
    setError(null);
    try {
      await api.cycles.setPeriodEnd(period.start_date, end);
      showToast(t(end ? 'period_end.saved' : 'period_end.cleared'));
      onClose();
      await onSaved();
    } catch (err) {
      const known: Record<string, string> = {
        'error.period_end_before_start': 'before_start',
        'error.period_end_too_late': 'too_late',
        'error.date_in_future': 'future',
      };
      const key = known[apiErrorDetail(err) ?? ''];
      setError(key ? t(`period_end.${key}`, { count: MAX_PERIOD_DAYS }) : t('error'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <BottomSheet open={period !== null} onClose={onClose} title={t('period_end.title')}>
      {period && (
        <div className="flex flex-col gap-3 pb-4">
          <p className="text-[13.5px] leading-relaxed text-ink-soft">
            {t('period_end.body', {
              date: parseDate(period.start_date).toLocaleDateString(i18n.language, { day: 'numeric', month: 'long' }),
            })}
          </p>
          <input
            type="date"
            aria-label={t('period_end.title')}
            value={date}
            min={period.start_date}
            max={earliest(formatDate(today()), periodEndDate(period.start_date, MAX_PERIOD_DAYS))}
            onChange={(e) => setDate(e.target.value)}
            onClick={openDatePicker}
            className="rounded-[10px] border-[0.5px] border-warm-300 bg-warm-50 px-3.5 py-3 text-[16px] text-ink outline-none transition-colors focus:border-ink"
          />
          {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
          <button
            type="button"
            onClick={() => save(date)}
            disabled={saving || !date}
            className="min-h-[48px] rounded-[10px] bg-ink px-5 text-[14px] font-medium text-warm-50 disabled:opacity-50"
          >
            {t('actions.confirm')}
          </button>
          {period.period_known && (
            <button
              type="button"
              onClick={() => save(null)}
              disabled={saving}
              className="min-h-[44px] rounded-[10px] text-[14px] text-warm-500 disabled:opacity-50"
            >
              {t('period_end.clear')}
            </button>
          )}
          <p className="text-[12.5px] leading-snug text-warm-500">{t('period_end.effect')}</p>
        </div>
      )}
    </BottomSheet>
  );
}
