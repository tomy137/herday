// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import type { PhaseInfo } from '../../api/client';
import { daysBetween, formatDate, formatRange, parseDate, today } from '../../lib/date-utils';

/** What is coming: estimated dates, the ones the calendar shows, and how far off they can be. */
export default function Forecast({ info, ovulation }: { info: PhaseInfo; ovulation: boolean }) {
  const { t, i18n } = useTranslation('common');
  const now = formatDate(today());
  const around = (date: string) =>
    t('forecast.around', { date: parseDate(date).toLocaleDateString(i18n.language, { day: 'numeric', month: 'long' }) });
  const lines: [string, string][] = [];
  // Dropped once past.
  if (ovulation && info.fertile_from && info.fertile_to && info.fertile_to >= now) {
    lines.push([t('forecast.fertile'), formatRange(info.fertile_from, info.fertile_to, i18n.language)]);
  }
  if (ovulation && info.ovulation_date && info.ovulation_date >= now) {
    lines.push([t('forecast.ovulation'), around(info.ovulation_date)]);
  }
  if (info.next_period_date) lines.push([t('forecast.period'), around(info.next_period_date)]);
  if (lines.length === 0) return null;
  const margin = info.next_period_date && info.next_period_to
    ? daysBetween(parseDate(info.next_period_date), parseDate(info.next_period_to))
    : 0;
  return (
    <div className="flex flex-col gap-1.5">
      <dl className="flex flex-col gap-1">
        {lines.map(([label, value]) => (
          <div key={label} className="flex items-baseline justify-between gap-3 text-[13.5px]">
            <dt className="text-ink-soft">{label}</dt>
            <dd className="text-right font-bold text-ink">{value}</dd>
          </div>
        ))}
      </dl>
      {margin > 0 && <p className="text-[12px] leading-snug text-warm-500">{t('forecast.hint', { count: margin })}</p>}
    </div>
  );
}
