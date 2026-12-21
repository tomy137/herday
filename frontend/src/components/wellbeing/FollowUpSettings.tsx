// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../../api/client';
import { useToast } from '../ui/Toast';
import SettingsGroup from '../settings/SettingsGroup';
import SettingsRow from '../settings/SettingsRow';
import InlineConfirm from '../ui/InlineConfirm';

/** « Mon suivi »: turn the check-in on or off, erase her answers. They are never shown,
 *  nor even counted: someone holding her phone finds nothing here. Her settings only. */
export default function FollowUpSettings() {
  const { t } = useTranslation('space');
  const { t: tCommon } = useTranslation('common');
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [confirmErase, setConfirmErase] = useState(false);

  useEffect(() => {
    api.wellbeing.prefs().then((p) => setEnabled(p.enabled)).catch(() => {});
  }, []);

  if (enabled === null) return null;

  const toggle = async () => {
    try {
      const p = await api.wellbeing.setPrefs(!enabled);
      setEnabled(p.enabled);
    } catch {
      showToast(tCommon('error'), 'error');
    }
  };

  const erase = async () => {
    try {
      await api.wellbeing.erase();
      setConfirmErase(false);
      showToast(t('followup.erased'));
    } catch {
      showToast(tCommon('error'), 'error');
    }
  };

  return (
    <SettingsGroup title={t('followup.group')}>
      <p className="px-[18px] py-3.5 text-[13px] leading-relaxed text-ink-soft">{t('followup.hint')}</p>
      <SettingsRow label={t('followup.toggle')} value={enabled ? t('followup.on') : t('followup.off')} onClick={toggle} />
      <SettingsRow label={t('followup.help')} onClick={() => navigate('/aide')} />
      {confirmErase ? (
        <InlineConfirm
          message={t('followup.erase_confirm')}
          confirmLabel={t('followup.erase_final')}
          onConfirm={erase}
          onCancel={() => setConfirmErase(false)}
        />
      ) : (
        <SettingsRow label={t('followup.erase')} tone="warn" onClick={() => setConfirmErase(true)} />
      )}
    </SettingsGroup>
  );
}
