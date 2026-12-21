// SPDX-License-Identifier: AGPL-3.0-or-later
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../api/client';
import type { Cycle } from '../api/client';
import Header from '../components/layout/Header';
import PeriodSheet from '../components/cycle/PeriodSheet';
import type { PeriodTarget } from '../components/cycle/PeriodSheet';
import { currentCycle, cycleStats, healthNotes, pastCycles } from '../lib/cycles';
import type { Stat } from '../lib/cycles';
import { parseDate, today } from '../lib/date-utils';
import { withAlpha, ZONE_HEX } from '../constants/phases';

/** Past cycles: total length and period length, entered or presumed. */
export default function Cycles() {
  const { t, i18n } = useTranslation('calendar');
  const { t: tCommon } = useTranslation('common');
  const [cycles, setCycles] = useState<Cycle[] | null>(null);
  const [error, setError] = useState(false);
  const [editing, setEditing] = useState<PeriodTarget | null>(null);

  const load = useCallback(
    () => api.cycles.list().then((c) => { setCycles(c); setError(false); }).catch(() => setError(true)),
    [],
  );
  useEffect(() => { void load(); }, [load]);

  const fmt = (iso: string, year = false) =>
    parseDate(iso).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}) });
  const days = (count: number) => t('history.days', { count });

  const current = cycles && currentCycle(cycles);
  const past = cycles ? pastCycles(cycles) : [];
  const stats = cycles && cycleStats(cycles);
  const notes = cycles ? healthNotes(cycles) : [];
  const dayOfCurrent = current
    ? Math.round((today().getTime() - parseDate(current.start_date).getTime()) / 86_400_000) + 1
    : 0;
  const scale = Math.max(28, dayOfCurrent, ...past.map((c) => c.cycle_length ?? 0));

  const statCard = (label: string, s: Stat | null, none: string) => (
    <div className="rounded-[20px] bg-warm-100 px-4 py-3.5">
      <div className="hd-caps text-warm-500">{label}</div>
      <div className="mt-1 text-[22px] font-bold leading-tight text-ink">{s ? days(s.average) : '—'}</div>
      <div className="mt-0.5 text-[12.5px] leading-snug text-ink-soft">
        {!s ? none : s.min === s.max ? t('history.based_on', { count: s.count }) : t('history.range', { min: s.min, max: s.max })}
      </div>
    </div>
  );

  /** A period nobody logged: starts from the estimated day, if there is one. */
  const addPeriod = (start_date = '') =>
    setEditing({ start_date, period_known: false, period_duration: stats?.period?.average ?? 5, isNew: true });

  const row = (c: Cycle, length: number, isCurrent: boolean) => {
    const entered = c.source === 'confirmed';
    const period = entered ? c.period_duration : null;
    const total = isCurrent
      ? t('history.current_day', { day: length })
      : c.length_known ? days(length) : t('history.about', { days: days(length) });
    const content = (
      <>
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-[14px] text-ink">
            {isCurrent
              ? t('history.since', { date: fmt(c.start_date, true) })
              : `${fmt(c.start_date)} – ${fmt(c.end_date!, true)}`}
          </span>
          <span className="flex-none text-[15px] font-bold text-ink">{total}</span>
        </div>
        <div className="mt-2 h-2.5 overflow-hidden rounded-full" style={{ width: `${(length / scale) * 100}%`, background: 'var(--color-warm-300)' }} aria-hidden="true">
          {period !== null && (
            <div
              className="h-full rounded-full"
              style={{
                width: `${Math.min(100, (period / length) * 100)}%`,
                background: c.period_known ? ZONE_HEX.nuit : withAlpha(ZONE_HEX.nuit, 0.45),
              }}
            />
          )}
        </div>
        <div className="mt-1.5 flex items-center justify-between text-[13px] text-ink-soft">
          <span>
            {period === null
              ? t('history.not_logged')
              : `${t('history.period', { days: days(period) })}${c.period_known ? '' : ` (${t('history.presumed')})`}`}
          </span>
          {entered
            ? <span className="text-warm-500" aria-hidden="true">›</span>
            : <span className="flex-none font-medium text-ink underline underline-offset-2">{t('history.log_dates')}</span>}
        </div>
      </>
    );
    return (
      <li key={c.start_date}>
        {entered ? (
          <button type="button" onClick={() => setEditing(c)} className="w-full rounded-[20px] bg-warm-100 px-4 py-3.5 text-left transition-colors hover:bg-warm-200">
            {content}
          </button>
        ) : (
          <button type="button" onClick={() => addPeriod(c.start_date)} className="w-full rounded-[20px] border border-dashed border-warm-300 px-4 py-3.5 text-left transition-colors hover:bg-warm-100">
            {content}
          </button>
        )}
      </li>
    );
  };

  return (
    <div>
      <Header rightLabel={tCommon('nav.calendar').toUpperCase()} />
      <div className="flex flex-col gap-4 px-5 pb-6 pt-2">
        <h1 className="text-[30px] font-bold leading-tight tracking-tight text-ink">{t('history.title')}</h1>
        {error && <p className="font-medium text-danger">{tCommon('error')}</p>}
        {!cycles && !error && <div className="loading-shimmer h-72 rounded-[14px]" />}
        {cycles && stats && (
          <>
            <div className="grid grid-cols-2 gap-2.5">
              {statCard(t('history.avg_cycle'), stats.cycle, t('history.avg_cycle_none'))}
              {statCard(t('history.avg_period'), stats.period, t('history.avg_period_none'))}
            </div>
            <p className="text-[13px] leading-relaxed text-ink-soft">{t('history.hint')}</p>
            <ul className="flex flex-col gap-2.5">
              {current && row(current, dayOfCurrent, true)}
              {past.map((c) => row(c, c.cycle_length!, false))}
            </ul>
            <button
              type="button"
              onClick={() => addPeriod()}
              className="min-h-[48px] rounded-[14px] border border-warm-300 text-[14px] font-medium text-ink"
            >
              {t('history.add')}
            </button>
            {notes.length > 0 && (
              <div className="rounded-[20px] border border-warm-300 px-4 py-3.5 text-[13px] leading-relaxed text-ink-soft">
                {notes.map((n) => <p key={n}>{t(`history.note.${n}`)}</p>)}
                <p className="mt-1.5">{t('history.note.advice')}</p>
              </div>
            )}
            {past.length === 0 && <p className="text-[13.5px] text-warm-500">{t('history.empty')}</p>}
          </>
        )}
      </div>
      <PeriodSheet period={editing} onClose={() => setEditing(null)} onSaved={load} />
    </div>
  );
}
