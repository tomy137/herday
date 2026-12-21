// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import type { PhaseInfo } from '../../api/client';
import { formatDate, formatRange, today } from '../../lib/date-utils';

/** What is coming, as ranges of days: neither date can be known in advance. */
export default function Forecast({ info, ovulation }: { info: PhaseInfo; ovulation: boolean }) {
  const { t, i18n } = useTranslation('common');
  const lines: [string, string][] = [];
  // Dropped once past: she most likely ovulated already.
  if (ovulation && info.ovulation_from && info.ovulation_to && info.ovulation_to >= formatDate(today())) {
    lines.push([t('forecast.ovulation'), formatRange(info.ovulation_from, info.ovulation_to, i18n.language)]);
  }
  if (info.next_period_from && info.next_period_to) {
    lines.push([t('forecast.period'), formatRange(info.next_period_from, info.next_period_to, i18n.language)]);
  }
  if (lines.length === 0) return null;
  return (
    <div className="flex flex-col gap-1.5">
      <dl className="flex flex-col gap-1">
        {lines.map(([label, range]) => (
          <div key={label} className="flex items-baseline justify-between gap-3 text-[13.5px]">
            <dt className="text-ink-soft">{label}</dt>
            <dd className="text-right font-bold text-ink">{range}</dd>
          </div>
        ))}
      </dl>
      <p className="text-[12px] leading-snug text-warm-500">{t('forecast.hint')}</p>
    </div>
  );
}
