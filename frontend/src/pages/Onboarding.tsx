// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api/client';
import type { Contraception, ExpertiseLevel, Pronouns, SpaceMember, SpaceRole } from '../api/client';
import { useAuth } from '../contexts/AuthContext';
import type { Phase } from '../lib/cycle-engine';
import { formatDate, today } from '../lib/date-utils';
import { ZONE_INK_HEX, ZONE_ORDER } from '../constants/phases';
import type { Zone } from '../constants/phases';
import OnbStep from '../components/onboarding/OnbStep';
import InviteForm from '../components/space/InviteForm';
import CycleDial from '../components/home/CycleDial';
import { zoneBounds } from '../lib/zones';
import { sinceText } from '../lib/space';
import { openDatePicker } from '../lib/date-input';

/** Steps of each path. The role is chosen first (its own screen, not counted). */
const OBSERVER_STEPS = ['welcome', 'invite', 'level', 'day', 'obs', 'first', 'tools'] as const;
const HER_STEPS = ['her_welcome', 'level', 'day', 'first', 'her_invite'] as const;
/**
 * Short welcome after accepting an invitation: the space already has data.
 * The invitation link opens in the browser, so on the web it ends by pointing
 * to the app.
 */
const ON_WEB = !Capacitor.isNativePlatform();
const JOINED_HER_STEPS: readonly StepKey[] = ['her_welcome', 'level', 'day', ...(ON_WEB ? (['app'] as const) : [])];
const JOINED_OBSERVER_STEPS: readonly StepKey[] = ['welcome', 'level', 'day', 'obs', ...(ON_WEB ? (['app'] as const) : [])];
type StepKey = (typeof OBSERVER_STEPS)[number] | (typeof HER_STEPS)[number] | 'app';
const GRACE_DAYS = 7;
const LEVELS: ExpertiseLevel[] = ['decouverte', 'bases', 'expert'];
const PRONOUNS: Pronouns[] = ['elle', 'il', 'iel'];
const CONTRACEPTION: Contraception[] = ['non', 'oui', 'inconnu'];
/** The phase shown on the dial for each moment of the « cycle as a day » step. */
const ZONE_PHASE: Record<Zone, Phase> = {
  nuit: 'menstruation',
  aube: 'post_menstrual',
  jour: 'ovulation',
  crepuscule: 'post_ovulatory',
};

function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  labelOf,
}: {
  options: T[];
  value: T | null;
  onChange: (v: T) => void;
  label: string;
  labelOf: (v: T) => string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="grid gap-1 rounded-[14px] border border-warm-300 bg-warm-100 p-1" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((o) => {
        const on = o === value;
        return (
          <button
            key={o}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o)}
            className={`min-h-[40px] rounded-[10px] text-[14px] transition-colors ${on ? 'bg-ink font-bold text-warm-50' : 'text-ink-soft'}`}
          >
            {labelOf(o)}
          </button>
        );
      })}
    </div>
  );
}

export default function Onboarding() {
  const { t, i18n } = useTranslation('onboarding');
  const { t: tPhases } = useTranslation('phases');
  const { t: tCommon } = useTranslation('common');
  const { t: tSpace } = useTranslation('space');
  const { user, refreshUser } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const joined = searchParams.get('joined') === '1';

  const [step, setStep] = useState(0);
  const [roleChoice, setRoleChoice] = useState<SpaceRole | null>(null);
  const [invitedEmail, setInvitedEmail] = useState<string | null>(null);
  // Her path saves the first entry before the last step: don't save it twice
  // if she goes back and forth.
  const [firstSaved, setFirstSaved] = useState(false);
  const [level, setLevel] = useState<ExpertiseLevel>('decouverte');
  const [nickname, setNickname] = useState('');
  const [pronouns, setPronouns] = useState<Pronouns>('elle');
  const [zone, setZone] = useState<Zone>('jour');
  const [date, setDate] = useState('');
  const [unknownDate, setUnknownDate] = useState(false);
  const [length, setLength] = useState('');
  const [contraception, setContraception] = useState<Contraception>('non');
  const [submitting, setSubmitting] = useState(false);
  // Who invited, and since when they use the app (joined path only).
  const [inviter, setInviter] = useState<SpaceMember | null>(null);

  useEffect(() => {
    if (!joined) return;
    api.space.get().then((s) => setInviter(s.members.find((m) => !m.is_me) ?? null)).catch(() => {});
  }, [joined]);

  const isHer = user?.role === 'menstruating';
  const steps: readonly StepKey[] = joined
    ? isHer ? JOINED_HER_STEPS : JOINED_OBSERVER_STEPS
    : isHer ? HER_STEPS : OBSERVER_STEPS;
  const isLast = step >= steps.length - 1;
  const TOTAL = steps.length;
  const key: StepKey = steps[Math.min(step, steps.length - 1)];

  const next = () => setStep((s) => s + 1);
  const back = step > 0 ? () => setStep((s) => s - 1) : undefined;

  const chooseRole = async () => {
    if (!roleChoice) return;
    setSubmitting(true);
    try {
      await api.space.setRole(roleChoice);
      await refreshUser();
      setStep(0);
    } finally {
      setSubmitting(false);
    }
  };

  const saveProfile = async () => {
    await api.users
      .update(
        isHer
          ? { expertise_level: level }
          : { expertise_level: level, partner_nickname: nickname.trim(), partner_pronouns: pronouns },
      )
      .catch(() => {});
    await refreshUser();
    next();
  };

  /** Save the first entry. Her path then goes on to the (optional) invite. */
  const saveFirstEntry = async () => {
    setSubmitting(true);
    try {
      if (!firstSaved) {
        await persistFirstEntry();
        setFirstSaved(true);
      }
      next();
    } finally {
      setSubmitting(false);
    }
  };

  const persistFirstEntry = async () => {
    await api.users.update({ contraception }).catch(() => {});
    if (date && !unknownDate) {
      await api.events.create({ event_type: 'period_started', event_date: date, confidence: isHer ? 1.0 : 0.8 });
    }
    const len = parseInt(length, 10);
    if (!Number.isNaN(len) && len >= 15 && len <= 50) {
      await api.events.create({
        event_type: 'cycle_length_info',
        event_date: formatDate(today()),
        metadata: { cycle_length: len },
      });
    }
  };

  /** Onboarding done: transparency_status leaves "not_yet" (the « onboarded » marker). */
  const complete = async () => {
    await api.users.update({ transparency_status: 'told_already' }).catch(() => {});
    await refreshUser();
    navigate('/', { replace: true });
  };

  const finish = async () => {
    setSubmitting(true);
    try {
      await persistFirstEntry();
      await complete();
    } finally {
      setSubmitting(false);
    }
  };

  /** Last step of a short (joined) path: nothing to save but the « onboarded » marker. */
  const advance = () => (isLast ? void finishHer() : next());

  const finishHer = async () => {
    setSubmitting(true);
    try {
      await complete();
    } finally {
      setSubmitting(false);
    }
  };

  const inputClass =
    'w-full rounded-[14px] border border-warm-300 bg-warm-100 px-3.5 py-3 text-[16px] text-ink outline-none transition-colors focus:border-ink';
  const bodyClass = 'text-[14.5px] leading-relaxed text-ink-soft';

  const inviterSince = inviter && (
    <p className="mt-5 rounded-[14px] bg-warm-100 px-4 py-3 text-[14px] leading-relaxed text-ink">
      {tSpace('joined_since', { inviter: inviter.email, date: sinceText(tSpace, i18n.language, inviter.since) })}
    </p>
  );

  // Who is this? Asked once, before anything else.
  if (!user?.role) {
    const roles: { value: SpaceRole; title: string; body: string }[] = [
      { value: 'menstruating', title: tSpace('role.mine_title'), body: tSpace('role.mine_body') },
      { value: 'observer', title: tSpace('role.partner_title'), body: tSpace('role.partner_body') },
    ];
    return (
      <OnbStep index={0} total={0} eyebrow={tSpace('role.eyebrow')} title={tSpace('role.title')} cta={tSpace('role.cta')} primaryDisabled={!roleChoice || submitting} onPrimary={chooseRole}>
        <p className={bodyClass}>{tSpace('role.body')}</p>
        <div role="radiogroup" aria-label={tSpace('role.title')} className="mt-5 flex flex-col gap-2.5">
          {roles.map((r) => {
            const on = r.value === roleChoice;
            return (
              <button
                key={r.value}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setRoleChoice(r.value)}
                className={`flex flex-col gap-1 rounded-[18px] border-2 bg-warm-100 px-4 py-4 text-left transition-colors ${on ? 'border-ink' : 'border-warm-300'}`}
              >
                <span className="text-[16px] font-bold text-ink">{r.title}</span>
                <span className="text-[13px] leading-snug text-warm-500">{r.body}</span>
              </button>
            );
          })}
        </div>
        <p className="mt-4 text-[12.5px] text-warm-500">{tSpace('role.final')}</p>
      </OnbStep>
    );
  }

  if (key === 'her_welcome') {
    return (
      <OnbStep index={step} total={TOTAL} eyebrow={tSpace('her.welcome_eyebrow')} title={tSpace('her.welcome_title')} cta={tSpace('her.welcome_cta')} onPrimary={next}>
        <p className={bodyClass}>{tSpace('her.welcome_body')}</p>
        <p className={`mt-3 ${bodyClass}`}>{tSpace(joined ? 'her.welcome_body2_joined' : 'her.welcome_body2')}</p>
        {inviterSince}
        <p className="mt-5 text-[14px] font-semibold leading-relaxed text-ink">{tSpace('her.welcome_private')}</p>
      </OnbStep>
    );
  }

  if (key === 'her_invite') {
    return (
      <OnbStep
        index={step}
        total={TOTAL}
        eyebrow={tSpace('invite_step.her_eyebrow')}
        title={tSpace('invite_step.her_title')}
        cta={invitedEmail ? t('step4.cta') : tSpace('invite_step.her_later')}
        primaryDisabled={submitting}
        onPrimary={finishHer}
        onBack={back}
      >
        <p className={`mb-5 ${bodyClass}`}>{tSpace('invite_step.her_body')}</p>
        {invitedEmail ? (
          <p className="rounded-[14px] bg-warm-100 px-4 py-3 text-[14px] text-ink">✓ {tSpace('invite_step.sent', { email: invitedEmail })}</p>
        ) : (
          <InviteForm label={tSpace('invite_step.her_email_label')} cta={tSpace('invite_step.her_send')} onSent={(_, email) => setInvitedEmail(email)} />
        )}
      </OnbStep>
    );
  }

  if (key === 'welcome') {
    return (
      <OnbStep index={step} total={TOTAL} eyebrow={t('step1.eyebrow')} title={t('step1.title')} cta={t('step1.cta')} onPrimary={next}>
        <p className={bodyClass}>{t('step1.body')}</p>
        <p className={`mt-3 ${bodyClass}`}>{t('step1.body2')}</p>
        {inviterSince}
        <p className="mt-5 text-[15px] font-semibold leading-relaxed text-ink">{t('step1.tagline')}</p>
        <p className={`mt-1.5 ${bodyClass}`}>{t('step1.body3')}</p>
        <p className="mt-5 text-[13.5px] italic leading-relaxed text-warm-500">{t('step1.aside')}</p>
      </OnbStep>
    );
  }

  if (key === 'invite') {
    return (
      <OnbStep
        index={step}
        total={TOTAL}
        eyebrow={tSpace('invite_step.eyebrow')}
        title={tSpace('invite_step.title')}
        cta={invitedEmail ? t('step2.cta') : tSpace('invite_step.later')}
        onPrimary={next}
        onBack={back}
      >
        <div className="flex flex-col gap-3">
          <p className={bodyClass}>{tSpace('invite_step.body1')}</p>
          <p className={bodyClass}>{tSpace('invite_step.body2')}</p>
          <p className="text-[14px] font-semibold leading-relaxed text-ink">{tSpace('invite_step.body3', { days: GRACE_DAYS })}</p>
          <div className="mt-2">
            {invitedEmail ? (
              <p className="rounded-[14px] bg-warm-100 px-4 py-3 text-[14px] text-ink">✓ {tSpace('invite_step.sent', { email: invitedEmail })}</p>
            ) : (
              <InviteForm label={tSpace('invite_step.email_label')} cta={tSpace('invite_step.send')} onSent={(_, email) => setInvitedEmail(email)} />
            )}
          </div>
        </div>
      </OnbStep>
    );
  }

  if (key === 'level') {
    return (
      <OnbStep index={step} total={TOTAL} eyebrow={isHer ? tSpace('her_view.level_eyebrow') : t('step_partner.eyebrow')} title={isHer ? tSpace('her.level_title') : t('step_partner.title')} cta={t('step_partner.cta')} onPrimary={saveProfile} onBack={back}>
        <p className="mb-4 text-[14px] leading-relaxed text-warm-500">{t('step_partner.body')}</p>
        <div role="radiogroup" aria-label={t('step_partner.title')} className="flex flex-col gap-2">
          {LEVELS.map((l) => {
            const on = l === level;
            return (
              <button
                key={l}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setLevel(l)}
                className={`flex flex-col gap-0.5 rounded-[16px] border-2 bg-warm-100 px-4 py-3 text-left transition-colors ${on ? 'border-ink' : 'border-warm-300'}`}
              >
                <span className="text-[15px] font-bold text-ink">{t(`step_partner.level.${l}.title`)}</span>
                <span className="text-[12.5px] text-warm-500">{t(`step_partner.level.${l}.body`)}</span>
              </button>
            );
          })}
        </div>
        {!isHer && (
          <>
          <div className="mt-6 flex flex-col gap-1.5">
            <label htmlFor="onb-nickname" className="text-[13px] font-medium text-ink-soft">
              {t('step_partner.nickname_label')} <span className="font-normal text-warm-500">{t('step_partner.optional')}</span>
            </label>
            <input id="onb-nickname" type="text" maxLength={40} value={nickname} onChange={(e) => setNickname(e.target.value)} aria-describedby="onb-nickname-hint" className={inputClass} />
            <p id="onb-nickname-hint" className="text-[12px] leading-snug text-warm-500">{t('step_partner.nickname_hint')}</p>
          </div>
          <div className="mt-5 flex flex-col gap-1.5">
            <div className="text-[13px] font-medium text-ink-soft">{t('step_partner.pronouns_label')}</div>
            <Segmented
              options={PRONOUNS}
              value={pronouns}
              onChange={setPronouns}
              label={t('step_partner.pronouns_label')}
              labelOf={(p) => tCommon(`partner.pronoun.${p}`).toLowerCase()}
            />
          </div>
          </>
        )}
      </OnbStep>
    );
  }

  if (key === 'day') {
    const bounds = zoneBounds(28);
    const b = bounds[zone];
    const mid = b ? Math.round((b[0] + b[1]) / 2) : 14;
    return (
      <OnbStep index={step} total={TOTAL} eyebrow={t('step3.eyebrow')} title={isHer ? tSpace('her.day_title') : t('step3.title')} cta={isLast ? t('step4.cta') : t('step3.cta')} primaryDisabled={submitting} onPrimary={advance} onBack={back}>
        <p className="mb-3 text-[14px] leading-relaxed text-warm-500">{t('step3.body')}</p>
        <div className="flex justify-center">
          <CycleDial dayInCycle={mid > 28 ? mid - 28 : mid} cycleLength={28} phase={ZONE_PHASE[zone]} zoneEndsIn={null} size={210} />
        </div>
        <div className="mt-3 grid grid-cols-4 gap-1.5">
          {ZONE_ORDER.map((z) => {
            const on = z === zone;
            return (
              <button
                key={z}
                type="button"
                aria-pressed={on}
                onClick={() => setZone(z)}
                className="min-h-[44px] rounded-[12px] border text-[12px] font-bold"
                style={{
                  background: on ? ZONE_INK_HEX[z] : 'var(--color-warm-100)',
                  borderColor: on ? ZONE_INK_HEX[z] : 'var(--color-warm-300)',
                  color: on ? 'var(--color-on-accent)' : 'var(--color-ink)',
                }}
              >
                {tPhases(`zones.${z}`)}
              </button>
            );
          })}
        </div>
        <div className="mt-3 flex flex-col gap-1.5 rounded-[18px] bg-warm-100 px-4 py-3.5">
          <div className="text-[12px] text-warm-500">{t(`moments.${zone}.phases`)}</div>
          <p className="text-[14.5px] leading-relaxed text-ink">{t(`moments.${zone}.body`)}</p>
          <p className="text-[13px] font-bold" style={{ color: ZONE_INK_HEX[zone] }}>{t(`moments.${zone}.posture`)}</p>
        </div>
        <p className="mt-3 text-[12.5px] leading-snug text-warm-500">{t('step3.more_info')}</p>
      </OnbStep>
    );
  }

  if (key === 'app') {
    return (
      <OnbStep index={step} total={TOTAL} eyebrow={tSpace('app_step.eyebrow')} title={tSpace('app_step.title')} cta={tSpace('app_step.web')} primaryDisabled={submitting} onPrimary={finishHer} onBack={back}>
        <div className="flex flex-col gap-3">
          <div className="rounded-[20px] bg-warm-100 px-4 py-4">
            <div className="text-[15px] font-bold text-ink">{tSpace('app_step.have_title')}</div>
            <p className="mt-1 text-[13.5px] leading-snug text-ink-soft">{tSpace('app_step.have_body', { email: user.email })}</p>
          </div>
          <div className="rounded-[20px] bg-warm-100 px-4 py-4">
            <div className="text-[15px] font-bold text-ink">{tSpace('app_step.get_title')}</div>
            <p className="mt-1 text-[13.5px] leading-snug text-ink-soft">{tSpace('app_step.get_body')}</p>
            <a href="/welcome#inscription" target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex min-h-[44px] items-center text-[14px] font-bold text-ink underline underline-offset-4">
              {tSpace('app_step.get_cta')}
            </a>
          </div>
        </div>
      </OnbStep>
    );
  }

  if (key === 'obs') {
    return (
      <OnbStep index={step} total={TOTAL} eyebrow={t('step_obs.eyebrow')} title={t('step_obs.title')} cta={isLast ? t('step4.cta') : t('step_obs.cta')} primaryDisabled={submitting} onPrimary={advance} onBack={back}>
        <div className="flex flex-col gap-5">
          <div>
            <div className="hd-caps mb-1.5 text-warm-500">{t('step_obs.obs_label')}</div>
            <p className={bodyClass}>{t('step_obs.obs_body')}</p>
          </div>
          <div>
            <div className="hd-caps mb-1.5 text-warm-500">{t('step_obs.echo_label')}</div>
            <p className={bodyClass}>{t('step_obs.echo_body')}</p>
          </div>
        </div>
      </OnbStep>
    );
  }

  if (key === 'first') {
    return (
      <OnbStep index={step} total={TOTAL} eyebrow={t('step4.eyebrow')} title={isHer ? tSpace('her.date_title') : t('step4.title')} cta={t('step4.cta_next')} primaryDisabled={submitting} onPrimary={isHer ? saveFirstEntry : next} onBack={back}>
        <p className="mb-5 text-[13.5px] leading-relaxed text-warm-500">{t('step4.body')}</p>
        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-2">
            <label htmlFor="onb-date" className="text-[13px] font-medium text-ink-soft">{t('step4.date_label')}</label>
            <input id="onb-date" type="date" max={formatDate(today())} value={date} disabled={unknownDate} onChange={(e) => setDate(e.target.value)} onClick={openDatePicker} className={`${inputClass} disabled:opacity-40`} />
            <label className="flex min-h-[44px] items-center gap-2.5 text-[14px] text-ink-soft">
              <input type="checkbox" checked={unknownDate} onChange={(e) => setUnknownDate(e.target.checked)} className="h-5 w-5" style={{ accentColor: 'var(--color-ink)' }} />
              {t('step4.unknown')}
            </label>
            {unknownDate && <p className="rounded-[14px] bg-warm-100 px-3.5 py-3 text-[13px] leading-snug text-ink-soft">{isHer ? tSpace('her.unknown_hint') : t('step4.unknown_hint')}</p>}
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="onb-length" className="text-[13px] font-medium text-ink-soft">
              {isHer ? tSpace('her.length_label') : t('step4.length_label')}
            </label>
            <input id="onb-length" type="number" min={15} max={50} inputMode="numeric" value={length} onChange={(e) => setLength(e.target.value)} aria-describedby="onb-length-hint" className={inputClass} />
            <p id="onb-length-hint" className="text-[12px] text-warm-500">{isHer ? tSpace('her_view.length_hint') : t('step4.length_hint')}</p>
          </div>
          <div className="flex flex-col gap-1.5">
            <div className="text-[13px] font-medium text-ink-soft">{isHer ? tSpace('her.contraception_label') : t('step4.contraception_label')}</div>
            <Segmented
              options={CONTRACEPTION}
              value={contraception}
              onChange={setContraception}
              label={t('step4.contraception_label')}
              labelOf={(c) => t(`step4.contraception.${c}`)}
            />
            {contraception === 'oui' && <p className="text-[12.5px] leading-snug text-ink-soft">{t('step4.contraception_hint')}</p>}
          </div>
          <div className="rounded-[16px] border border-warm-300 px-4 py-3 text-[13px] leading-snug text-ink-soft">
            <strong className="text-ink">{t('step4.confidence_title')}</strong> {t('step4.confidence_body')}
          </div>
        </div>
      </OnbStep>
    );
  }

  return (
    <OnbStep
      index={step}
      total={TOTAL}
      eyebrow={t('step_tools.eyebrow')}
      title={t('step_tools.title')}
      cta={t('step4.cta')}
      primaryDisabled={submitting}
      onPrimary={finish}
      onBack={back}
    >
      <div className="flex flex-col gap-3">
        <div className="rounded-[20px] bg-warm-100 px-4 py-4">
          <div className="text-[15px] font-bold text-ink">{t('step_tools.agenda_title')}</div>
          <p className="mt-1 text-[13.5px] leading-snug text-ink-soft">{t('step_tools.agenda_body')}</p>
        </div>
        <div className="rounded-[20px] bg-warm-100 px-4 py-4">
          <div className="text-[15px] font-bold text-ink">{t('step_tools.widget_title')}</div>
          <p className="mt-1 text-[13.5px] leading-snug text-ink-soft">{t('step_tools.widget_body')}</p>
        </div>
        <p className="text-[12.5px] text-warm-500">{t('step_tools.later')}</p>
      </div>
    </OnbStep>
  );
}
