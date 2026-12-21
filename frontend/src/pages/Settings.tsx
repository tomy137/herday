// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import { api, ApiError } from '../api/client';
import type { Contraception, Cycle, Event, Pronouns, UserUpdate, ExpertiseLevel } from '../api/client';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../components/ui/Toast';
import Header from '../components/layout/Header';
import SettingsGroup from '../components/settings/SettingsGroup';
import SettingsRow from '../components/settings/SettingsRow';
import CalendarFeedSettings from '../components/settings/CalendarFeedSettings';
import SpaceSettings from '../components/space/SpaceSettings';
import InlineConfirm from '../components/ui/InlineConfirm';
import FollowUpSettings from '../components/wellbeing/FollowUpSettings';
import BottomSheet from '../components/ui/BottomSheet';
import PeriodEndSheet from '../components/cycle/PeriodEndSheet';
import type { PeriodRef } from '../components/cycle/PeriodEndSheet';
import { currentCycle, periodEndDate } from '../lib/cycles';
import { formatDate, parseDate, today } from '../lib/date-utils';
import { openDatePicker } from '../lib/date-input';
import { APP_VERSION } from '../constants/version';
import { useThemePref } from '../lib/theme';
import type { ThemePref } from '../lib/theme';

const LANGUAGES = ['fr', 'en', 'de'] as const;
const LEVELS: ExpertiseLevel[] = ['decouverte', 'bases', 'expert'];
const THEMES: ThemePref[] = ['nuit', 'clair', 'auto'];
const PRONOUNS: Pronouns[] = ['elle', 'il', 'iel'];
const CONTRACEPTION: Contraception[] = ['non', 'oui', 'inconnu'];

/** Compact segmented control, one choice among a few. */
function Choice<T extends string>({ label, options, value, onChange, labelOf }: {
  label: string;
  options: readonly T[];
  value: T | null | undefined;
  onChange: (v: T) => void;
  labelOf: (v: T) => string;
}) {
  return (
    <div className="px-[18px] py-3.5">
      <div className="mb-2.5 text-[14px] text-ink">{label}</div>
      <div role="radiogroup" aria-label={label} className="flex gap-1.5">
        {options.map((o) => (
          <button
            key={o}
            type="button"
            role="radio"
            aria-checked={value === o}
            onClick={() => onChange(o)}
            className={`min-h-[40px] flex-1 rounded-[10px] px-1.5 text-[13px] leading-tight font-medium transition-colors ${
              value === o ? 'bg-ink text-warm-50' : 'bg-warm-200 text-ink-soft hover:bg-warm-300'
            }`}
          >
            {labelOf(o)}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function Settings() {
  const { t, i18n } = useTranslation('settings');
  const { t: tCommon } = useTranslation('common');
  const { t: tSpace } = useTranslation('space');
  const { t: tOnb } = useTranslation('onboarding');
  const { user, logout, refreshUser } = useAuth();
  const isHer = user?.role === 'menstruating';
  const navigate = useNavigate();
  const location = useLocation();
  const { showToast } = useToast();
  const [themePref, setThemePref] = useThemePref();

  const [events, setEvents] = useState<Event[]>([]);
  const [cycles, setCycles] = useState<Cycle[]>([]);
  const [editingEnd, setEditingEnd] = useState<PeriodRef | null>(null);
  const [nickname, setNickname] = useState(user?.partner_nickname ?? '');
  const [showData, setShowData] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [periodSheet, setPeriodSheet] = useState(false);
  const [periodDate, setPeriodDate] = useState('');
  const [periodError, setPeriodError] = useState<string | null>(null);
  const [savingPeriod, setSavingPeriod] = useState(false);

  const loadEvents = () =>
    Promise.all([
      api.events.list(0, 100).then((d) => setEvents(d.items)).catch(() => {}),
      api.cycles.list().then(setCycles).catch(() => {}),
    ]);

  useEffect(() => {
    void loadEvents();
  }, []);

  // « Inviter » from the grace banner lands on /settings#space.
  useEffect(() => {
    if (location.hash !== '#space') return;
    const id = window.setTimeout(() => document.getElementById('space')?.scrollIntoView({ behavior: 'smooth' }), 300);
    return () => window.clearTimeout(id);
  }, [location.hash]);

  const changeLanguage = async (lang: string) => {
    await i18n.changeLanguage(lang);
    api.users.update({ locale: lang }).catch(() => {});
  };

  const updateProfile = async (data: UserUpdate) => {
    try {
      await api.users.update(data);
      await refreshUser();
    } catch {
      showToast(tCommon('error'), 'error');
    }
  };

  const saveNickname = () => {
    if (nickname.trim() === (user?.partner_nickname ?? '')) return;
    void updateProfile({ partner_nickname: nickname.trim() });
  };


  const deleteAccount = async () => {
    setDeleting(true);
    try {
      await api.users.delete();
      await logout();
    } catch {
      showToast(tCommon('error'), 'error');
      setDeleting(false);
    }
  };

  const lastPeriodEvent = events
    .filter((e) => e.event_type === 'period_started')
    .sort((a, b) => b.event_date.localeCompare(a.event_date))[0];
  const lastPeriod = lastPeriodEvent?.event_date;
  const longDate = (iso: string) =>
    parseDate(iso).toLocaleDateString(i18n.language, { day: 'numeric', month: 'long', year: 'numeric' });
  const lastPeriodLabel = lastPeriod ? longDate(lastPeriod) : '—';
  const cycle = currentCycle(cycles);

  const openPeriodSheet = () => {
    setPeriodDate(lastPeriod ?? formatDate(today()));
    setPeriodError(null);
    setPeriodSheet(true);
  };

  // Correct the last period start. Without any recorded start yet, declare one.
  const savePeriod = async () => {
    if (!periodDate) return;
    setSavingPeriod(true);
    setPeriodError(null);
    try {
      if (lastPeriodEvent) {
        if (periodDate !== lastPeriodEvent.event_date) {
          await api.events.update(lastPeriodEvent.id, { event_date: periodDate });
        }
      } else {
        await api.events.create({ event_type: 'period_started', event_date: periodDate, confidence: 1.0 });
      }
      await loadEvents();
      setPeriodSheet(false);
      showToast(t('her_data.last_period_saved'));
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) setPeriodError(t('her_data.last_period_too_close'));
      else if (err instanceof ApiError && err.status === 422) setPeriodError(t('her_data.last_period_future'));
      else setPeriodError(tCommon('error'));
    } finally {
      setSavingPeriod(false);
    }
  };

  return (
    <div>
      <Header rightLabel={tCommon('nav.settings').toUpperCase()} />
      <div className="flex flex-col gap-[22px] px-5 pb-6 pt-2">
        <h1 className="text-[30px] font-bold leading-tight tracking-tight text-ink">{t('title')}</h1>

        {/* Partner: optional nickname + pronouns used in the app's sentences about her.
            Meaningless when it's her own cycle. */}
        {!isHer && (
          <>
            <SettingsGroup title={t('groups.partner')}>
              <div className="px-[18px] py-3.5">
                <label htmlFor="set-nickname" className="mb-1.5 block text-[14px] text-ink">{t('partner.nickname')}</label>
                <input
                  id="set-nickname"
                  type="text"
                  maxLength={40}
                  value={nickname}
                  placeholder={tCommon(`partner.pronoun.${user?.partner_pronouns ?? 'elle'}`)}
                  onChange={(e) => setNickname(e.target.value)}
                  onBlur={saveNickname}
                  onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                  aria-describedby="set-nickname-hint"
                  className="w-full rounded-[12px] border border-warm-300 bg-warm-50 px-3.5 py-2.5 text-[15px] text-ink outline-none focus:border-ink"
                />
                <p id="set-nickname-hint" className="mt-1.5 text-[12px] leading-snug text-warm-500">{t('partner.nickname_hint')}</p>
              </div>
              <Choice
                label={t('partner.pronouns')}
                options={PRONOUNS}
                value={user?.partner_pronouns}
                onChange={(p) => updateProfile({ partner_pronouns: p })}
                labelOf={(p) => tCommon(`partner.pronoun.${p}`).toLowerCase()}
              />
            </SettingsGroup>
          </>
        )}

        {/* Couple space: consent, members, invitation (replaces the transparency pact) */}
        <div id="space">
          <SpaceSettings />
        </div>

        {/* Her cycle */}
        <SettingsGroup title={isHer ? tSpace('settings_her.her_data') : t('groups.her_data')}>
          <SettingsRow
            label={t('her_data.last_period')}
            value={lastPeriodLabel}
            hint={t('her_data.last_period_hint')}
            onClick={openPeriodSheet}
          />
          {cycle?.period_duration && (
            <SettingsRow
              label={t('her_data.period_end')}
              value={longDate(periodEndDate(cycle.start_date, cycle.period_duration))}
              hint={cycle.period_known ? t('her_data.last_period_hint') : t('her_data.period_end_presumed')}
              onClick={() => setEditingEnd(cycle)}
            />
          )}
          <SettingsRow label={t('her_data.history')} hint={t('her_data.history_hint')} onClick={() => navigate('/cycles')} />
          <Choice
            label={t('her_data.contraception')}
            options={CONTRACEPTION}
            value={user?.contraception ?? null}
            onChange={(c) => updateProfile({ contraception: c })}
            labelOf={(c) => t(`her_data.contraception_options.${c}`)}
          />
        </SettingsGroup>

        {/* Her private check-in history (never shown on the partner's side) */}
        {isHer && <FollowUpSettings />}

        {/* Shared calendar (living iCal feed) */}
        <CalendarFeedSettings />

        {/* Journal */}
        <SettingsGroup title={t('groups.journal')}>
          <SettingsRow label={t('journal_section.history')} onClick={() => navigate('/echoes')} />
        </SettingsGroup>

        {/* Display — explanation level, theme, language */}
        <SettingsGroup title={t('groups.display')}>
          <Choice
            label={t('display.level')}
            options={LEVELS}
            value={user?.expertise_level}
            onChange={(l) => updateProfile({ expertise_level: l })}
            labelOf={(l) => tOnb(`step_partner.level.${l}.title`)}
          />
          <Choice
            label={t('display.theme')}
            options={THEMES}
            value={themePref}
            onChange={setThemePref}
            labelOf={(v) => t(`display.themes.${v}`)}
          />
          <Choice
            label={t('language.label')}
            options={LANGUAGES}
            value={(LANGUAGES as readonly string[]).includes(i18n.language.slice(0, 2)) ? (i18n.language.slice(0, 2) as (typeof LANGUAGES)[number]) : null}
            onChange={changeLanguage}
            labelOf={(lang) => t(`language.${lang}`)}
          />
        </SettingsGroup>

        {/* Understand & trust */}
        <SettingsGroup title={t('groups.about')}>
          <SettingsRow label={t('about.philosophy')} hint={t('about.philosophy_hint')} onClick={() => navigate('/info')} />
          <SettingsRow label={t('about.data')} hint={t('about.data_hint')} onClick={() => setShowData((v) => !v)} expanded={showData} />
          {showData && (
            <p className="px-[18px] pb-4 text-[13.5px] leading-relaxed text-ink-soft">{t('about.data_body')}</p>
          )}
          <SettingsRow label={t('about.version')} value={APP_VERSION} />
        </SettingsGroup>

        {/* Account */}
        <SettingsGroup title={t('account.title')}>
          {!showDeleteConfirm ? (
            <SettingsRow label={t('account.delete')} tone="warn" onClick={() => setShowDeleteConfirm(true)} />
          ) : (
            <InlineConfirm
              message={t('account.delete_confirm')}
              confirmLabel={t('account.delete_final')}
              busy={deleting}
              onConfirm={deleteAccount}
              onCancel={() => setShowDeleteConfirm(false)}
            />
          )}
        </SettingsGroup>

        <PeriodEndSheet period={editingEnd} onClose={() => setEditingEnd(null)} onSaved={async () => { await loadEvents(); }} />

        <BottomSheet open={periodSheet} onClose={() => setPeriodSheet(false)} title={t('her_data.last_period_edit')}>
          <div className="flex flex-col gap-3 pb-4">
            <p className="text-[13.5px] leading-relaxed text-ink-soft">{t('her_data.last_period_edit_body')}</p>
            <input
              type="date"
              aria-label={t('her_data.last_period')}
              value={periodDate}
              max={formatDate(today())}
              onChange={(e) => setPeriodDate(e.target.value)}
              onClick={openDatePicker}
              className="rounded-[10px] border-[0.5px] border-warm-300 bg-warm-50 px-3.5 py-3 text-[16px] text-ink outline-none transition-colors focus:border-ink"
            />
            {periodError && <p role="alert" className="text-[13px] text-danger">{periodError}</p>}
            <button
              type="button"
              onClick={savePeriod}
              disabled={savingPeriod || !periodDate}
              className="rounded-[10px] bg-ink px-5 py-3 text-[14px] font-medium text-warm-50 disabled:opacity-50"
            >
              {tCommon('actions.confirm')}
            </button>
          </div>
        </BottomSheet>

        <button
          type="button"
          onClick={logout}
          className="min-h-[48px] rounded-[14px] bg-warm-100 text-[14px] font-medium text-warm-500 transition-colors hover:bg-warm-200"
        >
          {tCommon('logout')}
        </button>
      </div>
    </div>
  );
}
