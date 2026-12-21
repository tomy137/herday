// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../../api/client';
import { concernOf } from '../../constants/violentometre';

/**
 * « Et toi, ça va ? » — shown now and then on HER home only: the situations of
 * the violentomètre, one at a time and in order, answered yes or no. The card
 * stays neutral until she opens it (some questions are blunt): someone glancing
 * at the screen reads nothing.
 */
export default function WellbeingCard() {
  const { t } = useTranslation('space');
  const navigate = useNavigate();
  const [item, setItem] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const [after, setAfter] = useState<'thanks' | 'talk' | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.wellbeing.due().then((r) => setItem(r.due ? r.item : null)).catch(() => setItem(null));
  }, []);

  if (item === null) return null;

  const send = async (yes: boolean | null) => {
    setBusy(true);
    try {
      const { help } = await api.wellbeing.answer(item, yes);
      if (yes === null) {
        setItem(null);
        return;
      }
      const concern = concernOf(item, yes);
      if (help || concern === 'help') navigate('/aide');
      else setAfter(concern === 'talk' ? 'talk' : 'thanks');
    } catch {
      setItem(null);
    } finally {
      setBusy(false);
    }
  };

  const button =
    'min-h-[48px] rounded-[14px] border border-warm-300 bg-warm-50 px-4 text-[15px] font-medium text-ink transition-colors hover:bg-warm-200 disabled:opacity-50';

  if (after) {
    return (
      <div role="status" className="rounded-[22px] bg-warm-100 px-5 py-4">
        <p className="text-[14px] leading-relaxed text-ink">{t(`wellbeing.${after}`)}</p>
        {after === 'talk' && (
          <button type="button" onClick={() => navigate('/aide')} className={`mt-3 w-full ${button}`}>
            {t('wellbeing.talk_cta')}
          </button>
        )}
      </div>
    );
  }

  return (
    <section aria-labelledby="wb-title" className="rounded-[22px] bg-warm-100 px-5 py-5">
      <div className="hd-caps mb-1.5 text-warm-500">{t('wellbeing.eyebrow')}</div>
      <h2 id="wb-title" className="text-[20px] font-bold leading-tight text-ink">{t('wellbeing.title')}</h2>
      {open ? (
        <>
          <p className="mt-2 text-[16px] leading-relaxed text-ink">{t(`wellbeing.items.${item}`)}</p>
          <div className="mt-3.5 grid grid-cols-2 gap-2">
            <button type="button" disabled={busy} onClick={() => send(true)} className={button}>{t('wellbeing.yes')}</button>
            <button type="button" disabled={busy} onClick={() => send(false)} className={button}>{t('wellbeing.no')}</button>
          </div>
        </>
      ) : (
        <>
          <p className="mt-1.5 text-[14px] leading-relaxed text-ink-soft">{t('wellbeing.body')}</p>
          <button type="button" onClick={() => setOpen(true)} className={`mt-3.5 w-full ${button}`}>{t('wellbeing.open')}</button>
        </>
      )}
      <button type="button" disabled={busy} onClick={() => send(null)} className="mt-1 min-h-[40px] w-full text-[13px] text-warm-500">
        {t('wellbeing.later')}
      </button>
      <p className="mt-1 text-[12px] leading-snug text-warm-500">{t('wellbeing.private')}</p>
    </section>
  );
}
