// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../contexts/AuthContext';
import { clearWidget } from '../../native/widgetBridge';
import SpaceSettings from './SpaceSettings';

/** Full-screen pause for an observer past the grace period without consent. */
export default function ConsentLocked() {
  const { t } = useTranslation('space');
  const { logout } = useAuth();

  // The home-screen widget must not keep showing her phase.
  useEffect(() => {
    void clearWidget();
  }, []);

  return (
    <div className="min-h-screen bg-warm-50">
      <div className="mx-auto flex max-w-md flex-col gap-5 px-5 pb-10 pt-[calc(2.5rem+var(--safe-area-inset-top,env(safe-area-inset-top)))]">
        <div>
          <div className="hd-caps mb-2 text-warm-500">{t('locked.eyebrow')}</div>
          <h1 className="text-[28px] font-bold leading-tight tracking-tight text-ink">{t('locked.title')}</h1>
          <p className="mt-3 text-[14.5px] leading-relaxed text-ink-soft">{t('locked.body')}</p>
        </div>
        <SpaceSettings standalone />
        <button
          type="button"
          onClick={logout}
          className="min-h-[48px] rounded-[14px] bg-warm-100 text-[14px] font-medium text-warm-500"
        >
          {t('locked.logout')}
        </button>
      </div>
    </div>
  );
}
