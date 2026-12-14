// SPDX-License-Identifier: AGPL-3.0-or-later
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../../api/client';
import type { SpaceMember, SpaceStatus } from '../../api/client';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../ui/Toast';
import SettingsGroup from '../settings/SettingsGroup';
import SettingsRow from '../settings/SettingsRow';
import InviteForm from './InviteForm';
import { graceDaysLeft } from '../../lib/space';

/** « Notre espace »: members, consent, invitation, revocation, import, export. */
export default function SpaceSettings({ standalone = false }: { standalone?: boolean }) {
  const { t } = useTranslation('space');
  const { t: tCommon } = useTranslation('common');
  const { refreshUser } = useAuth();
  const { showToast } = useToast();
  const [space, setSpace] = useState<SpaceStatus | null>(null);
  const [editingInvite, setEditingInvite] = useState(false);
  const [confirm, setConfirm] = useState<SpaceMember | 'leave' | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api.space.get().then(setSpace).catch(() => {});
  }, []);
  useEffect(load, [load]);

  if (!space) return null;

  const me = space.members.find((m) => m.is_me);
  const others = space.members.filter((m) => !m.is_me);
  const isObserver = space.role !== 'menstruating';
  const granted = space.consent_status === 'granted';
  const days = graceDaysLeft(space.grace_until);
  const canInvite = isObserver ? !granted : space.is_owner && others.length === 0;

  const status = isObserver
    ? granted ? t('settings.status_granted') : t('settings.status_pending')
    : others.length > 0 ? t('settings.status_granted') : t('settings.status_alone');

  const roleLabel = (m: SpaceMember) =>
    m.is_me ? t('settings.you') : m.role === 'menstruating' ? t('settings.her') : t('settings.partner');

  const run = async (fn: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    try {
      await fn();
      load();
      await refreshUser();
      if (done) showToast(done);
    } catch {
      showToast(tCommon('error'), 'error');
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  };

  const exportData = async () => {
    try {
      const data = await api.space.export();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `herdays-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      showToast(tCommon('error'), 'error');
    }
  };

  const inviteBlock = canInvite && (
    <div className="px-[18px] py-4">
      {space.invite && !editingInvite ? (
        <div className="flex flex-col gap-2.5">
          <p className="text-[13.5px] text-ink-soft">{t('settings.invite_sent_to', { email: space.invite.email })}</p>
          {space.invite.can_resend ? (
            <div className="flex gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => run(() => api.space.invite(space.invite!.email), t('settings.sent'))}
                className="min-h-[42px] flex-1 rounded-[10px] bg-ink text-[13px] font-medium text-warm-50 disabled:opacity-50"
              >
                {t('settings.resend')}
              </button>
              <button
                type="button"
                onClick={() => setEditingInvite(true)}
                className="min-h-[42px] flex-1 rounded-[10px] bg-warm-200 text-[13px] font-medium text-ink-soft"
              >
                {t('settings.change_email')}
              </button>
            </div>
          ) : (
            <p className="text-[12.5px] text-warm-500">{t('settings.no_more_invites')}</p>
          )}
        </div>
      ) : (
        <InviteForm
          label={isObserver ? t('settings.invite_label_her') : t('settings.invite_label_partner')}
          cta={t('settings.invite')}
          initialEmail={space.invite?.email ?? ''}
          onSent={(s) => {
            setSpace(s);
            setEditingInvite(false);
            showToast(t('settings.sent'));
            void refreshUser();
          }}
        />
      )}
    </div>
  );

  return (
    <SettingsGroup title={t('settings.group')} status={standalone ? undefined : status} >
      <div className="px-[18px] py-4">
        <div className="hd-caps mb-2" style={{ color: granted && (isObserver || others.length > 0) ? 'var(--color-success)' : 'var(--color-warm-500)' }}>
          {granted && (isObserver || others.length > 0) ? '✓ ' : ''}{status}
        </div>
        {isObserver && !granted && !space.locked && days !== null && days > 0 && (
          <p className="mb-2 text-[13.5px] font-medium text-ink">{t('settings.days_left', { count: days })}</p>
        )}
        <p className="text-[13.5px] leading-relaxed text-ink-soft">
          {space.is_owner ? t('settings.owner_hint') : isObserver && granted ? t('settings.observer_hint') : t('invite_step.body1')}
        </p>
      </div>

      {space.members.length > 1 && [me, ...others].filter(Boolean).map((m) => (
        <SettingsRow key={m!.id} label={roleLabel(m!)} value={m!.email} />
      ))}

      {inviteBlock}

      {space.is_owner && space.import_candidate_cycles != null && (
        <div className="px-[18px] py-4">
          <div className="mb-1 text-[14px] font-semibold text-ink">{t('settings.import_title')}</div>
          <p className="mb-3 text-[13.5px] leading-relaxed text-ink-soft">
            {t('settings.import_body', { count: space.import_candidate_cycles })}
          </p>
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={() => run(() => api.space.resolveImport('import'))}
              className="min-h-[42px] flex-1 rounded-[10px] bg-ink text-[13px] font-medium text-warm-50 disabled:opacity-50">
              {t('settings.import')}
            </button>
            <button type="button" disabled={busy} onClick={() => run(() => api.space.resolveImport('discard'))}
              className="min-h-[42px] flex-1 rounded-[10px] bg-warm-200 text-[13px] font-medium text-ink-soft disabled:opacity-50">
              {t('settings.discard')}
            </button>
          </div>
        </div>
      )}

      {space.is_owner && others.map((m) => (
        confirm !== null && confirm !== 'leave' && confirm.id === m.id ? (
          <div key={`rm-${m.id}`} className="px-[18px] py-4">
            <p className="mb-3 text-[13.5px] text-danger">{t('settings.remove_confirm', { email: m.email })}</p>
            <div className="flex gap-2">
              <button type="button" onClick={() => setConfirm(null)}
                className="min-h-[44px] flex-1 rounded-[10px] bg-warm-200 text-[13px] font-medium text-ink-soft">
                {tCommon('actions.cancel')}
              </button>
              <button type="button" disabled={busy} onClick={() => run(() => api.space.removeMember(m.id), t('settings.removed'))}
                className="min-h-[44px] flex-1 rounded-[10px] text-[13px] font-medium text-warm-50 disabled:opacity-50"
                style={{ background: 'var(--color-danger)' }}>
                {t('settings.remove_final')}
              </button>
            </div>
          </div>
        ) : (
          <SettingsRow key={`rm-${m.id}`} label={t('settings.remove', { email: m.email })} tone="warn" onClick={() => setConfirm(m)} />
        )
      ))}

      {!space.is_owner && isObserver && granted && (
        confirm === 'leave' ? (
          <div className="px-[18px] py-4">
            <p className="mb-3 text-[13.5px] text-danger">{t('settings.leave_confirm')}</p>
            <div className="flex gap-2">
              <button type="button" onClick={() => setConfirm(null)}
                className="min-h-[44px] flex-1 rounded-[10px] bg-warm-200 text-[13px] font-medium text-ink-soft">
                {tCommon('actions.cancel')}
              </button>
              <button type="button" disabled={busy} onClick={() => run(() => api.space.leave())}
                className="min-h-[44px] flex-1 rounded-[10px] text-[13px] font-medium text-warm-50 disabled:opacity-50"
                style={{ background: 'var(--color-danger)' }}>
                {t('settings.leave_final')}
              </button>
            </div>
          </div>
        ) : (
          <SettingsRow label={t('settings.leave')} tone="warn" onClick={() => setConfirm('leave')} />
        )
      )}

      {space.is_owner && (
        <SettingsRow label={t('settings.export')} hint={t('settings.export_hint')} onClick={exportData} />
      )}
    </SettingsGroup>
  );
}
