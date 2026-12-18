// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../../api/client';
import type { SpaceStatus } from '../../api/client';
import { useAuth } from '../../contexts/AuthContext';
import { apiErrorDetail, graceDaysLeft } from '../../lib/space';
import { useToast } from '../ui/Toast';

/**
 * Grace-period reminder for an observer whose partner hasn't consented yet.
 * No invitation yet → « Inviter » (to Settings). Invitation sent → « Relancer »
 * re-sends it in place, within the server's anti-spam limits (cooldown per
 * address + daily quota); otherwise just « Invitation envoyée ».
 */
export default function ConsentBanner() {
  const { t } = useTranslation('space');
  const { user } = useAuth();
  const { showToast } = useToast();
  const [space, setSpace] = useState<SpaceStatus | null>(null);
  const [busy, setBusy] = useState(false);

  const pending = !!user && user.role !== 'menstruating' && user.consent_status !== 'granted' && !user.locked;

  // Invitation state (sent? reminder allowed?); quiet on failure: the banner
  // then simply offers « Inviter ».
  const reload = () => api.space.get().then(setSpace).catch(() => {});

  useEffect(() => {
    if (pending) reload();
  }, [pending]);

  if (!pending) return null;
  // No deadline (accounts from before the couple mode): a gentle reminder.
  const days = graceDaysLeft(user.grace_until);
  const text =
    days === null ? t('banner.no_deadline') : days === 0 ? t('banner.pending_today') : t('banner.pending', { count: days });
  const invite = space?.invite ?? null;

  const remind = async () => {
    if (!invite) return;
    setBusy(true);
    try {
      setSpace(await api.space.invite(invite.email));
      showToast(t('banner.reminded'));
    } catch (err) {
      const code = apiErrorDetail(err)?.replace(/^error\./, '');
      showToast(t(`errors.${code === 'resend_too_soon' || code === 'invite_limit' ? code : 'generic'}`), 'error');
      reload();
    } finally {
      setBusy(false);
    }
  };

  const pill = 'shrink-0 rounded-[10px] px-3.5 py-2 text-[12.5px] font-medium';
  let action;
  if (!invite) {
    action = <Link to="/settings#space" className={`${pill} bg-ink text-warm-50`}>{t('banner.cta')}</Link>;
  } else if (invite.can_resend) {
    action = (
      <button type="button" onClick={remind} disabled={busy} className={`${pill} bg-ink text-warm-50 disabled:opacity-50`}>
        {t('banner.remind')}
      </button>
    );
  } else {
    action = <span className={`${pill} bg-warm-200 text-warm-500`}>{t('banner.sent')}</span>;
  }

  return (
    <div className="mx-5 mt-3 flex items-center gap-3 rounded-[16px] border border-warm-300 bg-warm-100 px-4 py-3">
      <p className="flex-1 text-[13px] leading-snug text-ink">{text}</p>
      {action}
    </div>
  );
}
