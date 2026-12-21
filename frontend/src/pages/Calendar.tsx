// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api/client';
import type { CalendarDay, JournalEntry, PhaseInfo } from '../api/client';
import type { Phase } from '../lib/cycle-engine';
import { formatDate, today, monthKey, parseDate } from '../lib/date-utils';
import { PHASE_HEX, PHASE_SOFT_HEX, PHASE_INK_HEX, PHASE_ZONE, ZONE_INK_HEX, withAlpha } from '../constants/phases';
import { PHASE_ORDER } from '../constants/phase-meta';
import { useAuth } from '../contexts/AuthContext';
import { canForecastPeriod, isHormonal } from '../lib/contraception';
import { usePartner } from '../lib/partner';
import { calendarView, inSamePhaseStretch } from '../lib/calendar';
import Header from '../components/layout/Header';
import CycleGraph from '../components/CycleGraph';
import NoteContent from '../components/journal/NoteContent';
import PhaseCard from '../components/home/PhaseCard';
import PhaseDetail from '../components/phase/PhaseDetail';

const MONTH_KEYS = [
  'january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december',
] as const;
const WEEKDAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;

/** Symbols for the key days, on top of the colour — readable without telling hues apart.
 *  Drop and sun are filled; the drop takes the full red of the period. */
const SYMBOLS = {
  drop: 'M12 3c3.5 4.5 6 8 6 11a6 6 0 0 1-12 0c0-3 2.5-6.5 6-11z',
  sun: 'M12 7.5a4.5 4.5 0 1 0 0 9a4.5 4.5 0 1 0 0-9M12 1.3v1M12 21.7v1M1.3 12h1M21.7 12h1M4.4 4.4l.7.7M18.9 18.9l.7.7M4.4 19.6l.7-.7M18.9 5.1l.7-.7',
  wave: 'M2 12c3-4 5-4 8 0s5 4 8 0 3-2 4-1',
} as const;
type SymbolKey = keyof typeof SYMBOLS;

function DaySymbol({ name, color, size = 12 }: { name: SymbolKey; color: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={name === 'wave' ? 'none' : color} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ stroke: color }}>
      <path d={SYMBOLS[name]} />
    </svg>
  );
}

/** Filled: my note. Hollow: my partner's shared note. */
function NoteDot({ color, hollow = false }: { color: string; hollow?: boolean }) {
  return (
    <span
      className="h-[5px] w-[5px] rounded-full"
      style={hollow ? { border: `1.2px solid ${color}` } : { background: color }}
    />
  );
}

const SWIPE_MIN_PX = 50;

/** Fertile days: a discreet line under the date, one symbol per day was unreadable. */
function FertileMark({ className }: { className: string }) {
  return <span aria-hidden="true" className={`h-[3px] rounded-full ${className}`} style={{ background: PHASE_HEX.ovulation }} />;
}

export default function Calendar() {
  const { t, i18n } = useTranslation('calendar');
  const { t: tCommon } = useTranslation('common');
  const { t: tPhases } = useTranslation('phases');
  const { t: tSpace } = useTranslation('space');
  const partnerNotes = usePartner().about(tSpace, 'journal.partner_notes');
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const paramPhase = searchParams.get('phase');
  const selectedPhase =
    paramPhase && (PHASE_ORDER as readonly string[]).includes(paramPhase) ? (paramPhase as Phase) : null;

  const now = today();
  const todayStr = formatDate(now);
  const { year, month, day: selectedDay } = calendarView(searchParams, todayStr);
  const [monthDays, setDays] = useState<CalendarDay[]>([]);
  // Hormonal contraception: only the period can be shown.
  const contraception = useAuth().user?.contraception;
  const phasesHidden = isHormonal(contraception);
  const forecast = canForecastPeriod(contraception);
  const days = phasesHidden
    ? monthDays.map((d) => (d.phase === 'menstruation' && (forecast || d.period_logged) ? d : { ...d, phase: null, fertile: false, ovulation_day: false }))
    : monthDays;
  const [loading, setLoading] = useState(true);
  const [hasData, setHasData] = useState(true);
  const [info, setInfo] = useState<PhaseInfo | null>(null);
  const [dayNote, setDayNote] = useState<{ date: string; entry: JournalEntry | null } | null>(null);
  const touchX = useRef<number | null>(null);

  useEffect(() => {
    setLoading(true);
    api.phases.calendar(monthKey(new Date(year, month, 1)))
      .then((data) => {
        setDays(data.days);
        setHasData(data.days.some((d) => d.phase !== null));
      })
      .catch(() => { setDays([]); setHasData(false); })
      .finally(() => setLoading(false));
  }, [year, month]);

  useEffect(() => {
    api.phases.today().then(setInfo).catch(() => {});
  }, []);

  const show = (view: { month?: string; day?: string; phase?: Phase | null }) =>
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      for (const [key, value] of Object.entries(view)) {
        if (value) next.set(key, value);
        else next.delete(key);
      }
      return next;
    }, { replace: true });
  const setSelectedPhase = (phase: Phase | null) => show({ phase });
  const goPrev = () => show({ month: monthKey(new Date(year, month - 1, 1)) });
  const goNext = () => show({ month: monthKey(new Date(year, month + 1, 1)) });

  const onTouchStart = (e: React.TouchEvent) => { touchX.current = e.touches[0].clientX; };
  const onTouchEnd = (e: React.TouchEvent) => {
    if (touchX.current == null) return;
    const dx = e.changedTouches[0].clientX - touchX.current;
    touchX.current = null;
    if (dx > SWIPE_MIN_PX) goPrev();
    else if (dx < -SWIPE_MIN_PX) goNext();
  };

  const firstDay = new Date(year, month, 1).getDay();
  const offset = firstDay === 0 ? 6 : firstDay - 1;

  const symbolFor = (day: CalendarDay): SymbolKey | null => {
    if (day.phase === 'menstruation') return 'drop';
    if (day.ovulation_day) return 'sun';
    if (day.phase === 'pre_menstrual') return 'wave';
    return null;
  };

  const selected = days.find((d) => d.date === selectedDay) ?? null;
  const hasNotes = !!selected && (selected.has_journal || selected.has_partner_journal);
  // The notes of the tapped day, both sides at once: read here, no extra tap.
  useEffect(() => {
    if (!hasNotes) return;
    let active = true;
    api.journal.get(selectedDay)
      .then((entry) => { if (active) setDayNote({ date: selectedDay, entry }); })
      .catch(() => { if (active) setDayNote({ date: selectedDay, entry: null }); });
    return () => { active = false; };
  }, [hasNotes, selectedDay]);
  const loadedNote = hasNotes && dayNote?.date === selectedDay ? dayNote : null;
  const openNote = () => navigate(`/journal?date=${selectedDay}`, { state: { from: 'calendar' } });
  const selectedPhaseOfDay = (selected?.phase as Phase | null) ?? null;
  // Legend filter first, else the tapped day's phase, else today's.
  const effectivePhase = selectedPhase ?? selectedPhaseOfDay ?? (info?.phase as Phase | undefined);
  // « Today » details (J, days left) only when the shown phase is today's
  // stretch: a tapped day in the same phase of another cycle is not « now ».
  const inTodayStretch =
    !!info && effectivePhase === info.phase
    && (!!selectedPhase || selectedDay === todayStr || inSamePhaseStretch(days, todayStr, selectedDay, info.phase));
  const selectedLabel = new Intl.DateTimeFormat(i18n.language, { weekday: 'long', day: 'numeric', month: 'long' })
    .format(parseDate(selectedDay))
    .replace(/^\w/, (c) => c.toUpperCase());

  // Cycle order, read like text (left → right, then down) in the 2-column grid.
  const legend: { phase: Phase; symbol: SymbolKey | null; label: string }[] = [
    { phase: 'menstruation', symbol: 'drop', label: tPhases('menstruation.short') },
    { phase: 'post_menstrual', symbol: null, label: tPhases('post_menstrual.short') },
    { phase: 'pre_ovulatory', symbol: null, label: tPhases('pre_ovulatory.short') },
    { phase: 'ovulation', symbol: null, label: t('ovulation_phase') },
    { phase: 'post_ovulatory', symbol: null, label: tPhases('post_ovulatory.short') },
    { phase: 'pre_menstrual', symbol: 'wave', label: tPhases('pre_menstrual.short') },
  ];

  return (
    <div>
      <Header rightLabel={tCommon('nav.calendar').toUpperCase()} />
      <div className="flex flex-col gap-4 px-5 pb-6 pt-2">
        {/* Month nav */}
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={goPrev}
            className="flex h-11 w-11 items-center justify-center rounded-full border border-warm-300 bg-warm-100 text-[22px] leading-none text-ink transition-all duration-150 active:scale-[0.94]"
            aria-label={t('prev_month')}
          >
            ‹
          </button>
          <div className="flex flex-col items-center">
            <h1 className="text-[22px] font-bold text-ink">
              {t(`months.${MONTH_KEYS[month]}`)} {year}
            </h1>
            <span className="text-[11px] text-warm-500">{t('swipe_hint')}</span>
          </div>
          <button
            type="button"
            onClick={goNext}
            className="flex h-11 w-11 items-center justify-center rounded-full border border-warm-300 bg-warm-100 text-[22px] leading-none text-ink transition-all duration-150 active:scale-[0.94]"
            aria-label={t('next_month')}
          >
            ›
          </button>
        </div>

        {loading ? (
          <div className="loading-shimmer h-72 rounded-[14px]" />
        ) : (
          <>
            {!hasData && (
              <div className="rounded-[14px] border border-warm-300 bg-warm-100 p-4 text-center">
                <p className="text-[13px] font-medium text-warm-500">{t('learning_badge')}</p>
              </div>
            )}

            <div onTouchStart={onTouchStart} onTouchEnd={onTouchEnd} className="flex flex-col gap-1">
              {/* Weekday header */}
              <div className="grid grid-cols-7 gap-1">
                {WEEKDAY_KEYS.map((wd) => (
                  <div key={wd} className="hd-meta py-1 text-center text-warm-500">
                    {t(`weekdays.${wd}`).slice(0, 1)}
                  </div>
                ))}
              </div>

              {/* Day cells */}
              <div className="grid grid-cols-7 gap-1">
                {Array.from({ length: offset }).map((_, i) => (
                  <div key={`e${i}`} style={{ aspectRatio: '1 / 1.1' }} />
                ))}
                {days.map((day, i) => {
                  const phase = day.phase as Phase | null;
                  const isToday = day.date === todayStr;
                  const isSelected = day.date === selectedDay;
                  const dimmed = selectedPhase && phase !== selectedPhase;
                  const dom = parseInt(day.date.split('-')[2], 10);
                  const bg = phase ? PHASE_SOFT_HEX[phase] : 'transparent';
                  const ink = phase ? PHASE_INK_HEX[phase] : 'var(--color-warm-500)';
                  // J only on the first day of each phase.
                  const firstOfPhase = phase && (i === 0 || days[i - 1].phase !== phase || day.day_in_cycle === 1);
                  const symbol = symbolFor(day);
                  return (
                    <button
                      key={day.date}
                      type="button"
                      onClick={() => {
                        // Below the day card, show the phase of the tapped day.
                        show({ month: day.date.slice(0, 7), day: day.date, phase: null });
                      }}
                      aria-pressed={isSelected}
                      aria-label={`${dom}${phase ? ` · ${tPhases(`${phase}.short`)}` : ''}${day.ovulation_day ? ` · ${t('ovulation_day')}` : ''}${day.fertile ? ` · ${t('fertile')}` : ''}${day.has_journal ? ` · ${t('noted')}` : ''}${day.has_partner_journal ? ` · ${partnerNotes}` : ''}`}
                      className="relative flex flex-col items-center justify-center gap-0.5 rounded-[10px] transition-opacity"
                      style={{
                        aspectRatio: '1 / 1.1',
                        background: bg,
                        color: ink,
                        border: isToday
                          ? '2px solid var(--color-ink)'
                          : isSelected
                            ? `1.5px solid ${ink}`
                            : '1px solid transparent',
                        opacity: dimmed ? 0.35 : 1,
                      }}
                    >
                      {symbol && (
                        <span className="absolute left-1 top-1"><DaySymbol name={symbol} color={symbol === 'drop' ? PHASE_HEX.menstruation : ink} /></span>
                      )}
                      {(day.has_journal || day.has_partner_journal) && (
                        <span className="absolute right-1 top-1.5 flex gap-0.5">
                          {day.has_partner_journal && <NoteDot color={ink} hollow />}
                          {day.has_journal && <NoteDot color={ink} />}
                        </span>
                      )}
                      {day.fertile && <FertileMark className="absolute inset-x-1.5 bottom-1" />}
                      <span className="text-[14px] leading-none" style={{ fontWeight: isToday ? 700 : 400 }}>{dom}</span>
                      {firstOfPhase && day.day_in_cycle != null && (
                        <span className="hd-meta font-bold leading-none" style={{ fontSize: '9px' }}>J{day.day_in_cycle}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Legend */}
            <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
              {legend.filter((l) => !phasesHidden || l.phase === 'menstruation').map((l) => (
                <button
                  key={l.phase}
                  type="button"
                  onClick={() => setSelectedPhase(l.phase === selectedPhase ? null : l.phase)}
                  aria-pressed={selectedPhase === l.phase}
                  className="flex min-h-[28px] items-center gap-2 text-left text-[12px] text-ink-soft"
                  style={{ opacity: selectedPhase && selectedPhase !== l.phase ? 0.4 : 1 }}
                >
                  <span
                    className="inline-flex h-4 w-5 items-center justify-center rounded-[4px]"
                    style={{ background: PHASE_SOFT_HEX[l.phase], border: `1px solid ${withAlpha(PHASE_INK_HEX[l.phase], 0.25)}` }}
                  >
                    {l.symbol && <DaySymbol name={l.symbol} color={l.symbol === 'drop' ? PHASE_HEX.menstruation : PHASE_INK_HEX[l.phase]} />}
                  </span>
                  {l.label}
                </button>
              ))}
            </div>

            {phasesHidden ? (
              <p className="text-[12.5px] leading-snug text-ink-soft">{t(forecast ? 'hormonal' : 'hormonal_no_forecast')}</p>
            ) : (
              <div className="flex flex-col gap-1.5 text-[12px] leading-snug text-ink-soft">
                <div className="flex flex-wrap gap-x-4 gap-y-1">
                  <span className="inline-flex items-center gap-2"><FertileMark className="w-5" />{t('fertile')}</span>
                  <span className="inline-flex items-center gap-2">
                    <DaySymbol name="sun" color="var(--color-ink-soft)" size={14} />
                    {t('ovulation_day')}
                  </span>
                </div>
                <p className="text-warm-500">
                  {t('fertile_hint')}{' '}
                  <button type="button" onClick={() => navigate('/choix')} className="font-medium text-ink underline underline-offset-2">
                    {t('fertile_why')}
                  </button>
                </p>
              </div>
            )}

            {/* Whose note is whose, once both sides write */}
            {days.some((d) => d.has_partner_journal) && (
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-ink-soft">
                <span className="inline-flex items-center gap-1.5"><NoteDot color="var(--color-ink)" />{t('my_notes')}</span>
                <span className="inline-flex items-center gap-1.5"><NoteDot color="var(--color-ink)" hollow />{partnerNotes}</span>
              </div>
            )}

            {/* Selected day */}
            <div className="flex flex-col gap-2.5 rounded-[20px] bg-warm-100 px-4 py-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[15px] font-bold text-ink">{selectedLabel}</div>
                {selectedPhaseOfDay && selected?.day_in_cycle != null && (
                  <span
                    className="rounded-[10px] px-2.5 py-1 text-[11px] font-bold"
                    style={{ background: ZONE_INK_HEX[PHASE_ZONE[selectedPhaseOfDay]], color: 'var(--color-on-accent)' }}
                  >
                    {tPhases(`zones.${PHASE_ZONE[selectedPhaseOfDay]}`)} · J{selected.day_in_cycle}
                  </span>
                )}
              </div>
              {selectedPhaseOfDay && (
                <div className="text-[13px] text-ink-soft">{tPhases(`${selectedPhaseOfDay}.short`)}</div>
              )}
              {hasNotes && !loadedNote && <div className="loading-shimmer h-16 rounded-[12px]" />}
              {loadedNote?.entry && selected?.has_journal && (
                <section className="border-t border-warm-300 pt-2.5">
                  <h2 className="hd-caps mb-2 text-warm-500">{t('my_notes')}</h2>
                  <NoteContent note={loadedNote.entry} />
                </section>
              )}
              {loadedNote?.entry?.partner && (
                <section className="border-t border-warm-300 pt-2.5">
                  <h2 className="hd-caps mb-2 text-warm-500">{partnerNotes}</h2>
                  <NoteContent note={loadedNote.entry.partner} />
                </section>
              )}
              {loadedNote && !loadedNote.entry && (
                <p role="alert" className="text-[13px] font-medium text-danger">{tCommon('error')}</p>
              )}
              {selectedDay <= todayStr && (
                <button
                  type="button"
                  onClick={openNote}
                  className={`min-h-[44px] rounded-[12px] text-[14px] ${
                    selected?.has_journal ? 'border border-warm-300 font-medium text-ink' : 'bg-ink font-bold text-warm-50'
                  }`}
                >
                  {selected?.has_journal ? t('edit_note_day') : t('note_day')}
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => navigate('/cycles')}
              className="hd-card flex min-h-[52px] items-center justify-between text-left"
            >
              <span className="text-[15px] text-ink">{t('history.title')}</span>
              <span className="text-warm-500" aria-hidden="true">→</span>
            </button>

            {/* Complete card of the selected (or current) phase, then the science */}
            {effectivePhase && info && !phasesHidden && (
              <>
                <PhaseCard phase={effectivePhase} info={info} current={inTodayStretch} />
                <div className="rounded-[20px] bg-warm-100 px-2 pb-2 pt-3.5">
                  <CycleGraph
                    dayInCycle={selected?.day_in_cycle ?? info.day_in_cycle}
                    cycleLength={selected?.cycle_length ?? info.cycle_length}
                    phase={effectivePhase}
                    periodDuration={selected?.period_duration ?? info.period_duration}
                    onSelectPhase={setSelectedPhase}
                  />
                </div>
                <PhaseDetail phase={effectivePhase} />
                <button
                  type="button"
                  onClick={() => navigate(`/echoes?phase=${effectivePhase}`)}
                  className="hd-card flex min-h-[52px] items-center justify-between text-left"
                >
                  <span className="text-[15px] text-ink">{t('see_echoes')}</span>
                  <span className="text-warm-500">→</span>
                </button>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
