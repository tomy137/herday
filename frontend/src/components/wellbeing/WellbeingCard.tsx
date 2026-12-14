// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../../api/client';
import type { WellbeingLevel } from '../../api/client';

const LEVELS: WellbeingLevel[] = ['vert', 'orange', 'rouge'];

/**
 * « Et toi, ça va ? » — shown now and then on HER home only. Neutral look on
 * purpose (no alarm colour, no « violence » word): someone glancing at the
 * screen sees a wellbeing question. A worrying answer opens the help page.
 */
export default function WellbeingCard() {
  const { t } = useTranslation('space');
  const navigate = useNavigate();
  const [due, setDue] = useState(false);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.wellbeing.due().then((r) => setDue(r.due)).catch(() => setDue(false));
  }, []);

  if (!due) return null;

  const send = async (level: WellbeingLevel | null) => {
    setBusy(true);
    try {
      await api.wellbeing.answer(level);
      if (level === 'orange' || level === 'rouge') {
        navigate('/aide');
        return;
      }
      if (level === null) setDue(false);
      else setDone(true);
    } catch {
      setDue(false);
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <div className="rounded-[22px] bg-warm-100 px-5 py-4">
        <p className="text-[14px] leading-relaxed text-ink">{t('wellbeing.thanks')}</p>
      </div>
    );
  }

  return (
    <section aria-labelledby="wb-title" className="rounded-[22px] bg-warm-100 px-5 py-5">
      <div className="hd-caps mb-1.5 text-warm-500">{t('wellbeing.eyebrow')}</div>
      <h2 id="wb-title" className="text-[20px] font-bold leading-tight text-ink">{t('wellbeing.title')}</h2>
      <p className="mt-1.5 text-[14px] leading-relaxed text-ink-soft">{t('wellbeing.body')}</p>
      <div className="mt-3.5 flex flex-col gap-2">
        {LEVELS.map((level) => (
          <button
            key={level}
            type="button"
            disabled={busy}
            onClick={() => send(level)}
            className="min-h-[48px] rounded-[14px] border border-warm-300 bg-warm-50 px-4 py-2.5 text-left text-[14px] leading-snug text-ink transition-colors hover:bg-warm-200 disabled:opacity-50"
          >
            {t(`wellbeing.${level}`)}
          </button>
        ))}
        <button
          type="button"
          disabled={busy}
          onClick={() => send(null)}
          className="min-h-[40px] text-[13px] text-warm-500"
        >
          {t('wellbeing.later')}
        </button>
      </div>
      <p className="mt-1 text-[12px] leading-snug text-warm-500">{t('wellbeing.private')}</p>
    </section>
  );
}
