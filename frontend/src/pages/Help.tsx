// SPDX-License-Identifier: AGPL-3.0-or-later
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { HELP_RESOURCES, VIOLENTOMETRE_URL } from '../constants/help-resources';

/** Helplines after a worrying check-in. Only reachable from her account. */
export default function Help() {
  const { t, i18n } = useTranslation('space');
  const navigate = useNavigate();
  const lang = (['fr', 'en', 'de'] as const).find((l) => i18n.language.startsWith(l)) ?? 'fr';

  // Quick exit: straight back to a neutral screen, without this page in the
  // back-stack.
  const quickExit = () => navigate('/', { replace: true });

  return (
    <div className="flex flex-col gap-5 px-5 pb-6 pt-4">
      <div className="flex justify-end">
        <button
          type="button"
          onClick={quickExit}
          className="min-h-[40px] rounded-full bg-ink px-4 text-[13px] font-semibold text-warm-50"
        >
          {t('help.quick_exit')}
        </button>
      </div>
      <div>
        <div className="hd-caps mb-2 text-warm-500">{t('help.eyebrow')}</div>
        <h1 className="text-[28px] font-bold leading-tight tracking-tight text-ink">{t('help.title')}</h1>
        <p className="mt-3 text-[14.5px] leading-relaxed text-ink-soft">{t('help.body')}</p>
      </div>
      <ul className="flex flex-col gap-2.5">
        {HELP_RESOURCES[lang].map((r) => (
          <li key={r.name} className="rounded-[20px] bg-warm-100 px-4 py-4">
            <div className="text-[15px] font-bold text-ink">{r.name}</div>
            <p className="mt-1 text-[13.5px] leading-snug text-ink-soft">{r.detail}</p>
            <a
              href={r.href}
              target={r.href.startsWith('http') ? '_blank' : undefined}
              rel="noreferrer"
              className="mt-3 inline-flex min-h-[42px] items-center rounded-[12px] bg-ink px-4 text-[13.5px] font-medium text-warm-50"
            >
              {r.action}
            </a>
          </li>
        ))}
      </ul>
      <section aria-labelledby="learn-title" className="rounded-[20px] border border-warm-300 px-4 py-4">
        <h2 id="learn-title" className="text-[15px] font-bold text-ink">{t('help.learn_title')}</h2>
        <p className="mt-1 text-[13.5px] leading-snug text-ink-soft">{t('help.learn_body')}</p>
        <a
          href={VIOLENTOMETRE_URL}
          target="_blank"
          rel="noreferrer"
          className="mt-3 inline-flex min-h-[42px] items-center rounded-[12px] border border-warm-300 px-4 text-[13.5px] font-medium text-ink"
        >
          {t('help.violentometre')}
        </a>
      </section>
      <p className="text-[13px] leading-relaxed text-ink-soft">{t('help.privacy')}</p>
      <p className="text-[12px] leading-relaxed text-warm-500">{t('help.source')}</p>
    </div>
  );
}
