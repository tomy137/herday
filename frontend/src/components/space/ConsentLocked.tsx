// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../contexts/AuthContext';
import { clearWidget } from '../../native/widgetBridge';
import { api } from '../../api/client';
import InlineConfirm from '../ui/InlineConfirm';
import SpaceSettings from './SpaceSettings';

/** Full-screen pause for an observer past the grace period without consent. */
export default function ConsentLocked() {
  const { t } = useTranslation('space');
  const { t: tSettings } = useTranslation('settings');
  const { logout } = useAuth();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Settings are out of reach while paused: leaving for good must stay possible.
  const deleteAccount = async () => {
    setDeleting(true);
    try {
      await api.users.delete();
      await logout();
    } catch {
      setDeleting(false);
    }
  };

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
        {confirmDelete ? (
          <div className="rounded-[14px] bg-warm-100">
            <InlineConfirm
              message={tSettings('account.delete_confirm')}
              confirmLabel={tSettings('account.delete_final')}
              busy={deleting}
              onConfirm={deleteAccount}
              onCancel={() => setConfirmDelete(false)}
            />
          </div>
        ) : (
          <button type="button" onClick={() => setConfirmDelete(true)} className="min-h-[44px] text-[13px] text-danger">
            {tSettings('account.delete')}
          </button>
        )}
      </div>
    </div>
  );
}
