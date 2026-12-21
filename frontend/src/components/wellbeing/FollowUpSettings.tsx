// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../../api/client';
import { useToast } from '../ui/Toast';
import SettingsGroup from '../settings/SettingsGroup';
import SettingsRow from '../settings/SettingsRow';

/** « Mon suivi »: turn the check-in on or off. Her answers are never kept, so there is
 *  nothing to read here for someone holding her phone. Her settings only. */
export default function FollowUpSettings() {
  const { t } = useTranslation('space');
  const { t: tCommon } = useTranslation('common');
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [enabled, setEnabled] = useState<boolean | null>(null);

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

  return (
    <SettingsGroup title={t('followup.group')}>
      <p className="px-[18px] py-3.5 text-[13px] leading-relaxed text-ink-soft">{t('followup.hint')}</p>
      <SettingsRow label={t('followup.toggle')} value={enabled ? t('followup.on') : t('followup.off')} onClick={toggle} />
      <SettingsRow label={t('followup.help')} onClick={() => navigate('/aide')} />
    </SettingsGroup>
  );
}
