// SPDX-License-Identifier: AGPL-3.0-or-later
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../contexts/AuthContext';
import { graceDaysLeft } from '../../lib/space';

/** Grace-period reminder for an observer whose partner hasn't consented yet. */
export default function ConsentBanner() {
  const { t } = useTranslation('space');
  const { user } = useAuth();
  if (!user || user.role === 'menstruating' || user.consent_status === 'granted' || user.locked) return null;
  const days = graceDaysLeft(user.grace_until);
  if (days === null) return null;
  const text = days === 0 ? t('banner.pending_today') : t('banner.pending', { count: days });
  return (
    <div className="mx-5 mt-3 flex items-center gap-3 rounded-[16px] border border-warm-300 bg-warm-100 px-4 py-3">
      <p className="flex-1 text-[13px] leading-snug text-ink">{text}</p>
      <Link to="/settings#space" className="shrink-0 rounded-[10px] bg-ink px-3.5 py-2 text-[12.5px] font-medium text-warm-50">
        {t('banner.cta')}
      </Link>
    </div>
  );
}
