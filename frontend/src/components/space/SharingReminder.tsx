// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../../api/client';

const DAY_MS = 86_400_000;
/** First reminder a month after sharing is noticed on this device, then every three months. */
const FIRST_DAYS = 30;
const EVERY_DAYS = 90;

/**
 * Reminds HER, now and then, who sees her cycle and that she can stop sharing.
 * Never rendered on the partner's side. The date lives on the device only: the
 * server doesn't need to know.
 */
export default function SharingReminder({ userId }: { userId: string }) {
  const { t } = useTranslation('space');
  const navigate = useNavigate();
  const [email, setEmail] = useState<string | null>(null);
  const key = `herday-sharing-reminder-${userId}`;

  const schedule = (days: number) => {
    try {
      localStorage.setItem(key, String(Date.now() + days * DAY_MS));
    } catch {
      // storage unavailable: no reminder on this device
    }
  };

  useEffect(() => {
    let stored: string | null;
    try {
      stored = localStorage.getItem(key);
    } catch {
      return;
    }
    if (stored && Number(stored) > Date.now()) return;
    api.space.get().then((space) => {
      const other = space.is_owner ? space.members.find((m) => !m.is_me) : undefined;
      if (!other) localStorage.removeItem(key);
      else if (stored) setEmail(other.email);
      else schedule(FIRST_DAYS);
    }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  if (!email) return null;

  const close = () => {
    schedule(EVERY_DAYS);
    setEmail(null);
  };

  const button =
    'min-h-[48px] rounded-[14px] border border-warm-300 bg-warm-50 px-3 text-[14px] font-medium text-ink transition-colors hover:bg-warm-200';

  return (
    <section aria-labelledby="sharing-title" className="rounded-[22px] bg-warm-100 px-5 py-5">
      <h2 id="sharing-title" className="text-[18px] font-bold leading-tight text-ink">{t('sharing_reminder.title')}</h2>
      <p className="mt-1.5 break-words text-[14px] leading-relaxed text-ink-soft">{t('sharing_reminder.body', { email })}</p>
      <div className="mt-3.5 grid grid-cols-2 gap-2">
        <button type="button" onClick={() => { close(); navigate('/settings#space'); }} className={button}>
          {t('sharing_reminder.review')}
        </button>
        <button type="button" onClick={close} className={button}>{t('sharing_reminder.ok')}</button>
      </div>
    </section>
  );
}
