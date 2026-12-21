// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import type { Pronouns, UserUpdate, ExpertiseLevel } from '../api/client';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../components/ui/Toast';
import Header from '../components/layout/Header';
import SettingsGroup from '../components/settings/SettingsGroup';
import SettingsRow from '../components/settings/SettingsRow';
import CalendarFeedSettings from '../components/settings/CalendarFeedSettings';
import ContraceptionChoice from '../components/settings/ContraceptionChoice';
import LevelExample from '../components/settings/LevelExample';
import SpaceSettings from '../components/space/SpaceSettings';
import InlineConfirm from '../components/ui/InlineConfirm';
import FollowUpSettings from '../components/wellbeing/FollowUpSettings';
import { APP_VERSION } from '../constants/version';
import { useThemePref } from '../lib/theme';
import type { ThemePref } from '../lib/theme';

const LANGUAGES = ['fr', 'en', 'de'] as const;
const LEVELS: ExpertiseLevel[] = ['decouverte', 'bases', 'expert'];
const THEMES: ThemePref[] = ['nuit', 'clair', 'auto'];
const PRONOUNS: Pronouns[] = ['elle', 'il', 'iel'];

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

  const [nickname, setNickname] = useState(user?.partner_nickname ?? '');
  const [showData, setShowData] = useState(false);
  const [showContraception, setShowContraception] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);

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
          <SettingsRow label={t('her_data.history')} hint={t('her_data.history_hint')} onClick={() => navigate('/cycles')} />
          <SettingsRow
            label={t('her_data.contraception')}
            hint={t(`her_data.contraception_options.${user?.contraception ?? 'none'}`)}
            onClick={() => setShowContraception((v) => !v)}
            expanded={showContraception}
          />
          {showContraception && (
            <div className="px-[18px] pb-4 pt-3">
              <ContraceptionChoice
                label={t('her_data.contraception')}
                value={user?.contraception ?? null}
                isHer={isHer}
                onChange={(c) => updateProfile({ contraception: c })}
              />
            </div>
          )}
        </SettingsGroup>

        {/* Her private check-in (never shown on the partner's side) */}
        {isHer && <FollowUpSettings />}

        {/* Shared calendar (living iCal feed) */}
        <CalendarFeedSettings />

        {/* Display — explanation level, theme, language */}
        <SettingsGroup title={t('groups.display')}>
          <div>
            <Choice
              label={t('display.level')}
              options={LEVELS}
              value={user?.expertise_level}
              onChange={(l) => updateProfile({ expertise_level: l })}
              labelOf={(l) => tOnb(`step_partner.level.${l}.title`)}
            />
            {user?.expertise_level && <LevelExample level={user.expertise_level} />}
          </div>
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
          <SettingsRow label={t('about.evidence')} hint={t('about.evidence_hint')} onClick={() => navigate('/choix')} />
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
