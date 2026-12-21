// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { CHOICE_GROUPS, STUDIES } from '../constants/studies';
import type { AppChoice, Level } from '../constants/studies';
import { useAuth } from '../contexts/AuthContext';

const LEVELS: Level[] = ['solid', 'probable', 'choice'];

/** Readable without colour: full, half and empty dot. */
function LevelTag({ level }: { level: Level }) {
  const { t } = useTranslation('evidence');
  const fill = { solid: '100%', probable: '50%', choice: '0%' }[level];
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[12px] font-medium text-ink-soft">
      <span
        aria-hidden="true"
        className="h-2.5 w-2.5 rounded-full border border-ink"
        style={{ background: `linear-gradient(90deg, var(--color-ink) ${fill}, transparent ${fill})` }}
      />
      {t(`levels.${level}`)}
    </span>
  );
}

function Choice({ choice }: { choice: AppChoice }) {
  const { t } = useTranslation('evidence');
  const points = choice.points ? t(`choices.${choice.key}.points`, { returnObjects: true }) as string[] : [];
  return (
    <details className="group rounded-[16px] bg-warm-100">
      <summary className="flex min-h-[56px] cursor-pointer list-none items-center gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
        <span className="flex flex-1 flex-col gap-1">
          <span className="text-[15px] font-bold leading-tight text-ink">{t(`choices.${choice.key}.title`)}</span>
          <LevelTag level={choice.level} />
        </span>
        <span aria-hidden="true" className="text-warm-500 transition-transform group-open:rotate-90">›</span>
      </summary>
      <div className="flex flex-col gap-3.5 px-4 pb-4 pt-1">
        {(['what', 'why', 'limit'] as const).map((part) => (
          <section key={part}>
            <h3 className="mb-1 text-[13px] font-bold text-ink">{t(part)}</h3>
            <p className="text-[14px] leading-relaxed text-ink-soft">{t(`choices.${choice.key}.${part}`)}</p>
            {part === 'what' && points.length > 0 && (
              <ul className="mt-2 flex list-disc flex-col gap-1.5 pl-4 text-[14px] leading-relaxed text-ink-soft">
                {points.map((p) => <li key={p}>{p}</li>)}
              </ul>
            )}
          </section>
        ))}
        <section>
          <h3 className="mb-1 text-[13px] font-bold text-ink">{t('studies')}</h3>
          <ul className="flex flex-col">
            {choice.studies.map((id) => {
              const study = STUDIES[id];
              const notes = [
                study.read !== 'full' && t(`read.${study.read}`),
                'funding' in study && study.funding && t(`funding.${study.funding}`),
              ].filter(Boolean);
              return (
                <li key={id}>
                  <a href={study.href} target="_blank" rel="noreferrer" className="flex min-h-[40px] flex-wrap items-center gap-x-2 text-[13px] leading-snug text-warm-500">
                    <span className="font-medium text-ink underline underline-offset-4">{study.label}</span>
                    {notes.length > 0 && <span>{notes.join(' · ')}</span>}
                  </a>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </details>
  );
}

/** « Nos choix »: each structural decision, the studies behind it, what they don't prove. */
export default function Evidence() {
  const { t } = useTranslation('evidence');
  const { t: tCommon } = useTranslation('common');
  const navigate = useNavigate();
  const isHer = useAuth().user?.role === 'menstruating';

  return (
    <div className="flex flex-col gap-6 px-5 pb-6 pt-3">
      <div>
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="-ml-2 min-h-[44px] px-2 text-[14px] text-warm-500"
        >
          ‹ {tCommon('actions.back')}
        </button>
        <h1 className="text-[28px] font-bold leading-tight tracking-tight text-ink">{t('title')}</h1>
        <p className="mt-3 text-[14.5px] leading-relaxed text-ink-soft">{t('intro')}</p>
      </div>

      <dl className="flex flex-col gap-2">
        {LEVELS.map((level) => (
          <div key={level}>
            <dt><LevelTag level={level} /></dt>
            <dd className="pl-4 text-[13px] leading-snug text-warm-500">{t(`levels_hint.${level}`)}</dd>
          </div>
        ))}
      </dl>

      {CHOICE_GROUPS.map((group) => (
        <section key={group.key} className="flex flex-col gap-2">
          <h2 className="text-[18px] font-bold text-ink">{t(`groups.${group.key}`)}</h2>
          {group.choices.filter((c) => isHer || !c.herOnly).map((c) => <Choice key={c.key} choice={c} />)}
        </section>
      ))}

      <section>
        <h2 className="mb-2 text-[18px] font-bold text-ink">{t('method_title')}</h2>
        <p className="text-[14px] leading-relaxed text-ink-soft">{t('method')}</p>
      </section>

      <section>
        <h2 className="mb-2 text-[18px] font-bold text-ink">{t('misuse_title')}</h2>
        <p className="text-[14px] leading-relaxed text-ink-soft">{t('misuse')}</p>
      </section>
    </div>
  );
}
